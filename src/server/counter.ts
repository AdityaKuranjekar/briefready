export interface Counter {
  take(key: string, windowStart: number, limit: number): Promise<boolean>;
}

interface WindowCount {
  start: number;
  count: number;
}

function nextCount(current: WindowCount | undefined, start: number, limit: number): WindowCount | null {
  if (current && current.start > start) return null;
  const count = current?.start === start ? current.count : 0;
  return count < limit ? { start, count: count + 1 } : null;
}

// For tests and single-process use. Counts are process-local and reset on restart.
export function createMemoryCounter(): Counter {
  const counts = new Map<string, WindowCount>();
  return {
    async take(key, start, limit) {
      const next = nextCount(counts.get(key), start, limit);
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
  return {
    async take(key, start, limit) {
      const stub = binding.get(binding.idFromName(key));
      const response = await stub.fetch("https://counter.internal/take", {
        method: "POST",
        body: JSON.stringify({ start, limit }),
      });
      if (response.status === 204) return true;
      if (response.status === 429) return false;
      throw new Error("Counter unavailable.");
    },
  };
}

interface CounterTransaction {
  get<T>(key: string): Promise<T | undefined>;
  put<T>(key: string, value: T): Promise<void>;
}

interface CounterState {
  storage: { transaction<T>(run: (tx: CounterTransaction) => Promise<T>): Promise<T> };
}

// Each key has one Durable Object. Storage transactions make its increments atomic.
export class FixedWindowCounter {
  constructor(private readonly state: CounterState) {}

  async fetch(request: Request): Promise<Response> {
    // Only the Worker can reach this binding and supply the window and cap.
    const { start, limit } = await request.json() as { start: number; limit: number };
    const allowed = await this.state.storage.transaction(async (tx) => {
      const next = nextCount(await tx.get<WindowCount>("window"), start, limit);
      if (!next) return false;
      await tx.put("window", next);
      return true;
    });
    return new Response(null, { status: allowed ? 204 : 429 });
  }
}
