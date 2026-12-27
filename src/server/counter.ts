export interface Counter {
  /** Adds `amount` (1 by default, negative to give back) unless that would pass the limit. */
  take(key: string, windowStart: number, limit: number, expiresAt: number, amount?: number): Promise<boolean>;
  read?(key: string, windowStart: number): Promise<number>;
}

interface WindowCount {
  start: number;
  count: number;
  expiresAt?: number;
}

const encoder = new TextEncoder();

export async function hashVisitor(ip: string, day: number, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  // The UTC day rotates the visitor key, and the server secret protects the small IP search space.
  const saltedIp = encoder.encode(JSON.stringify(["briefready-visitor", day, ip]));
  const digest = await crypto.subtle.sign("HMAC", key, saltedIp);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function nextCount(current: WindowCount | undefined, start: number, limit: number, amount = 1): WindowCount | null {
  if (current && current.start > start) return null;
  const count = current?.start === start ? current.count : 0;
  return count + amount <= limit ? { start, count: Math.max(0, count + amount) } : null;
}

// For tests and single-process use. Counts are process-local and reset on restart.
export function createMemoryCounter(): Counter {
  const counts = new Map<string, WindowCount>();
  return {
    async read(key, start) {
      const current = counts.get(key);
      return current?.start === start ? current.count : 0;
    },
    async take(key, start, limit, _, amount) {
      const next = nextCount(counts.get(key), start, limit, amount);
      if (!next) return false;
      counts.set(key, next);
      return true;
    },
  };
}

export interface CounterBinding {
  idFromName(name: string): unknown;
  get(id: unknown): { fetch(input: string, init: RequestInit): Promise<Response> };
}

export function createCloudflareCounter(binding: CounterBinding): Counter {
  const send = (key: string, body: object) => binding.get(binding.idFromName(key))
    .fetch("https://counter.internal/take", { method: "POST", body: JSON.stringify(body) });
  return {
    async read(key, start) {
      const response = await send(key, { start, read: true });
      if (!response.ok) throw new Error("Counter unavailable.");
      return (await response.json() as { count: number }).count;
    },
    async take(key, start, limit, expiresAt, amount) {
      const response = await send(key, { start, limit, expiresAt, amount });
      if (response.status === 204) return true;
      if (response.status === 429) return false;
      throw new Error("Counter unavailable.");
    },
  };
}

interface CounterTransaction {
  get<T>(key: string): Promise<T | undefined>;
  put<T>(key: string, value: T): Promise<void>;
  delete(key: string): Promise<boolean>;
  setAlarm(time: number): Promise<void>;
}

interface CounterState {
  storage: { transaction<T>(run: (tx: CounterTransaction) => Promise<T>): Promise<T> };
}

// Each key has one Durable Object. Storage transactions make its increments atomic.
export class FixedWindowCounter {
  constructor(private readonly state: CounterState) {}

  async fetch(request: Request): Promise<Response> {
    // Only the Worker can reach this binding and supply the window and cap.
    const { start, limit, expiresAt, amount, read } = await request.json() as { start: number; limit: number; expiresAt: number; amount?: number; read?: true };
    if (read) {
      const count = await this.state.storage.transaction(async (tx) => {
        const current = await tx.get<WindowCount>("window");
        return current?.start === start ? current.count : 0;
      });
      return Response.json({ count });
    }
    const allowed = await this.state.storage.transaction(async (tx) => {
      const current = await tx.get<WindowCount>("window");
      if (expiresAt <= Date.now()) return false;
      const next = nextCount(current, start, limit, amount);
      const window = next ?? (current?.start === start && current.expiresAt === undefined ? current : undefined);
      if (window) {
        await tx.put("window", { ...window, expiresAt });
        if (current?.expiresAt !== expiresAt) await tx.setAlarm(expiresAt);
      }
      return next !== null;
    });
    return new Response(null, { status: allowed ? 204 : 429 });
  }

  async alarm(): Promise<void> {
    await this.state.storage.transaction(async (tx) => {
      const window = await tx.get<WindowCount>("window");
      if (window?.expiresAt === undefined) return;
      if (window.expiresAt <= Date.now()) await tx.delete("window");
      else await tx.setAlarm(window.expiresAt);
    });
  }
}
