import { afterEach, describe, expect, it, vi } from "vitest";
import { handleErrors } from "./errors";

const ORIGIN = "https://briefready.app";
const DSN = "https://publickey@o1.ingest.example.invalid/42";
const PHONE = "+91 98765 43210";
const EMAIL = "priya.client@example.com";
const WORDS = "Please redo the wedding logo for Sharma Sweets";
const SECRETS = [PHONE, "98765", EMAIL, "priya", WORDS, "Sharma", "wedding", "203.0.113.9", "token=abc"];
const FILE = "/assets/index-Ab12Cd34.js";

const allow = async () => true;

function request(body: string, headers: Record<string, string> = {}, method = "POST") {
  return new Request(`${ORIGIN}/api/errors`, {
    method,
    headers: { Origin: ORIGIN, "Content-Type": "application/x-sentry-envelope", "CF-Connecting-IP": "203.0.113.9", ...headers },
    body: method === "POST" ? body : undefined,
  });
}

const envelope = (event: object, header: object = { event_id: "a".repeat(32) }) =>
  [header, { type: "event" }, event].map((part) => JSON.stringify(part)).join("\n");

const plain = envelope({ exception: { values: [{ type: "TypeError", value: "Failed to fetch" }] } });

function upstream() {
  const calls: { url: string; init?: RequestInit }[] = [];
  const fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), init });
    return new Response(null, { status: 200 });
  };
  return { calls, fetch };
}

const expectClean = (text: string) => {
  for (const secret of SECRETS) expect(text).not.toContain(secret);
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe("handleErrors", () => {
  it("refuses other methods, origins, types, large bodies and wrong shapes", async () => {
    const { calls, fetch } = upstream();
    const status = async (req: Request, limit = allow) => (await handleErrors(req, { SENTRY_DSN: DSN }, limit, { fetch })).status;
    expect(await status(request("", {}, "GET"))).toBe(405);
    expect(await status(request(plain, { Origin: "https://evil.example" }))).toBe(403);
    expect(await status(request(plain, { "Sec-Fetch-Site": "cross-site" }))).toBe(403);
    expect(await status(request(plain, { "Content-Type": "application/json" }))).toBe(415);
    expect(await status(request("x".repeat(9_000)))).toBe(413);
    expect(await status(request("not json"))).toBe(400);
    expect(await status(request(`${plain}\n{}`))).toBe(400);
    expect(await status(request(envelope({ message: WORDS })))).toBe(400);
    expect(await status(request(plain), async () => false)).toBe(429);
    expect(calls).toHaveLength(0);
  });

  it("answers 204 and sends nothing without SENTRY_DSN", async () => {
    const { calls, fetch } = upstream();
    for (const SENTRY_DSN of [undefined, "", "nonsense"]) {
      expect((await handleErrors(request(plain), { SENTRY_DSN }, allow, { fetch })).status).toBe(204);
    }
    expect(calls).toHaveLength(0);
  });

  it("drops everything outside the allowed shape and forwards no address", async () => {
    const { calls, fetch } = upstream();
    const all = `${WORDS} ${PHONE} ${EMAIL}`;
    const body = envelope({
      event_id: all, message: all, release: all, breadcrumbs: [{ message: all }], user: { email: EMAIL }, extra: { all },
      request: { url: `${ORIGIN}/?token=abc` }, tags: { screen: all, browser: all, note: all },
      exception: { values: [{ type: all, value: all, cause: all, stacktrace: { frames: [
        { filename: `${FILE}?token=abc`, lineno: 1, colno: 2 },
        { filename: FILE, lineno: PHONE, colno: 2 },
        { filename: FILE, lineno: 3, colno: 4, function: all, vars: { all }, context_line: all },
      ] } }] },
    }, { dsn: all });
    expect((await handleErrors(request(body), { SENTRY_DSN: DSN }, allow, { fetch })).status).toBe(204);
    expect(calls[0]?.url).toBe("https://o1.ingest.example.invalid/api/42/envelope/?sentry_version=7&sentry_key=publickey");
    expect(calls[0]?.init?.headers).toEqual({ "Content-Type": "application/x-sentry-envelope" });
    const forwarded = String(calls[0]?.init?.body);
    expectClean(forwarded);
    const event = JSON.parse(forwarded.split("\n")[2]!);
    expect(event.exception.values[0]).toEqual({
      type: "Error", value: "[hidden]", stacktrace: { frames: [{ filename: FILE, lineno: 3, colno: 4, in_app: true }] },
    });
    expect(event.tags).toEqual({ screen: "unknown", browser: "other" });
    expect(event.release).toBeUndefined();
  });

  it("still answers 204 when the upstream fails", async () => {
    const fetch = async () => { throw new Error("down"); };
    expect((await handleErrors(request(plain), { SENTRY_DSN: DSN }, allow, { fetch })).status).toBe(204);
  });
});

async function browser() {
  const bodies: string[] = [];
  const listeners: Record<string, (event: unknown) => void> = {};
  vi.stubGlobal("location", { origin: ORIGIN, hash: "#c=token=abc" });
  vi.stubGlobal("navigator", { userAgent: "Mozilla/5.0 Chrome/140.0 Safari/537.36" });
  vi.stubGlobal("addEventListener", (name: string, listener: (event: unknown) => void) => { listeners[name] = listener; });
  vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => { bodies.push(String(init.body)); return new Response(null); });
  return { bodies, listeners, ...await import("../web/errors/errors") };
}

describe("browser reports", () => {
  it("does nothing without setup", async () => {
    const { bodies, listeners, startErrors, reportError } = await browser();
    startErrors({ release: "abc" });
    reportError(new Error("x"), "home");
    expect(listeners).toEqual({});
    expect(bodies).toHaveLength(0);
  });

  it("never lets client text leave, from message, stack or cause, and the server takes the report", async () => {
    const { bodies, listeners, startErrors } = await browser();
    startErrors({ dsn: DSN, release: "1.2.3" });
    const message = `${WORDS} ${PHONE} ${EMAIL}\n    at ${ORIGIN}/assets/Sharma-98765432.js:1:2`;
    const error = new TypeError(message, { cause: new Error(message) });
    error.stack = [
      `TypeError: ${message}`,
      `    at ${WORDS} (${ORIGIN}${FILE}:10:20)`,
      `    at ${ORIGIN}/?token=abc:1:2`,
      `    at https://other.example${FILE}:1:2`,
      `${PHONE} ${EMAIL}`,
    ].join("\n");
    listeners.error?.({ error });
    listeners.unhandledrejection?.({ reason: message });
    listeners.unhandledrejection?.({ reason: { name: EMAIL, message: PHONE, stack: WORDS } });
    expect(bodies.length).toBeGreaterThan(0);
    for (const body of bodies) expectClean(body);
    const event = JSON.parse(bodies[0]!.split("\n")[2]!);
    expect(event.exception.values[0]).toEqual({ type: "TypeError", value: "[hidden]", stacktrace: { frames: [{ filename: FILE, lineno: 10, colno: 20 }] } });
    expect(event.tags).toEqual({ screen: "client", browser: "chrome" });

    const { calls, fetch } = upstream();
    expect((await handleErrors(request(bodies[0]!), { SENTRY_DSN: DSN }, allow, { fetch })).status).toBe(204);
    const forwarded = String(calls[0]?.init?.body);
    expectClean(forwarded);
    expect(forwarded).toContain(FILE);
    expect(forwarded).toContain('"release":"1.2.3"');
  });

  it("sends a known message, the same error once and at most five", async () => {
    const { bodies, startErrors, reportError } = await browser();
    startErrors({ dsn: DSN });
    reportError(new TypeError("Failed to fetch"), "home");
    reportError(new TypeError("Failed to fetch"), "home");
    expect(bodies).toHaveLength(1);
    expect(bodies[0]).toContain("Failed to fetch");
    for (let line = 1; line < 10; line++) reportError({ name: "Error", stack: `@${ORIGIN}${FILE}:${line}:1` });
    expect(bodies).toHaveLength(5);
  });
});
