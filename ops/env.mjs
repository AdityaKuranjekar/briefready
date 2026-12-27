// Runs the real Worker, counters and browser reading code in Node, with a fake AI provider.
// Nothing here opens a network connection: global fetch is replaced and refuses other addresses.
import { AsyncLocalStorage } from "node:async_hooks";
import { existsSync, readFileSync } from "node:fs";
import { registerHooks, stripTypeScriptTypes } from "node:module";

process.removeAllListeners("warning");
registerHooks({
  resolve(specifier, context, next) {
    if (specifier.startsWith(".") && context.parentURL?.endsWith(".ts")) {
      const candidate = new URL(`${specifier}.ts`, context.parentURL);
      if (existsSync(candidate)) return next(candidate.href, context);
    }
    return next(specifier, context);
  },
  load(url, context, next) {
    if (!url.endsWith(".ts")) return next(url, context);
    return { format: "module", shortCircuit: true, source: stripTypeScriptTypes(readFileSync(new URL(url), "utf8"), { mode: "transform" }) };
  },
});

const load = (path) => import(new URL(`../src/${path}.ts`, import.meta.url).href);
const [{ default: worker, FixedWindowCounter }, { startReading }, { result: copy }, spend, model] = await Promise.all([
  load("server/worker"), load("web/extract"), load("web/copy"), load("server/spend"), load("extract/model"),
]);
export { spend, model };

export const SITE = "https://briefready.test";
export const DUMMY_KEY = "dummy-key-not-real";
export const sleep = (ms, signal) => new Promise((resolve, reject) => {
  if (signal?.aborted) return reject(signal.reason);
  const stop = () => { clearTimeout(timer); reject(signal.reason); };
  const timer = setTimeout(() => { signal?.removeEventListener("abort", stop); resolve(); }, ms);
  signal?.addEventListener("abort", stop, { once: true });
});

/** The real FixedWindowCounter class over in-memory storage. Transactions run one at a time per object. */
export function counters() {
  const objects = new Map();
  const ops = { requests: 0, writes: 0, deletes: 0, alarms: 0 };
  function create() {
    const values = new Map();
    let queue = Promise.resolve();
    const tx = {
      get: async (key) => structuredClone(values.get(key)),
      put: async (key, value) => { ops.writes++; values.set(key, structuredClone(value)); },
      delete: async (key) => { ops.deletes++; return values.delete(key); },
      setAlarm: async () => { ops.alarms++; },
    };
    const object = new FixedWindowCounter({ storage: { transaction(run) {
      const result = queue.then(() => run(tx));
      queue = result.catch(() => {});
      return result;
    } } });
    return { object, values };
  }
  return {
    ops,
    count: (name) => objects.get(name)?.values.get("window")?.count ?? 0,
    names: () => [...objects.keys()],
    binding: {
      idFromName: (name) => name,
      get(name) {
        if (!objects.has(name)) objects.set(name, create());
        const { object } = objects.get(name);
        return { fetch: (url, init) => { ops.requests++; return object.fetch(new Request(url, init)); } };
      },
    },
  };
}

export const workerEnv = (store, extra = {}) => ({
  GEMINI_API_KEY: DUMMY_KEY,
  ASSETS: { fetch: async () => new Response("<!doctype html>", { headers: { "Content-Type": "text/html" } }) },
  COUNTERS: store.binding,
  ...extra,
});

/** One Gemini-shaped answer: two points quoted from the standard test message. */
export const SOURCE = "Need a one-page site for our bakery. We'll send photos. Orders on WhatsApp.";
const ANSWER = JSON.stringify({ points: [{ type: "pages", title: "One-page site", quote: "one-page site", settles: [] }] });
export const answer = (text = ANSWER, usage) => Response.json({
  candidates: [{ content: { parts: [{ text }] } }], ...(usage ? { usageMetadata: usage } : {}),
});

/** Log lines the Worker printed, and every line it may still be writing after the user has left. */
export const logs = [];
console.log = (line) => logs.push(String(line));
export const print = (line = "") => process.stdout.write(`${line}\n`);

const context = new AsyncLocalStorage();
export const running = new Set();
const track = (promise) => {
  running.add(promise);
  promise.finally(() => running.delete(promise)).catch(() => {});
  return promise;
};

globalThis.fetch = (input, init = {}) => {
  const scope = context.getStore();
  if (!scope) throw new Error("Blocked: request outside a simulation.");
  if (String(input).startsWith("https://generativelanguage.googleapis.com/")) return scope.provider(input, init);
  if (input !== "/api/extract") throw new Error("Blocked: unexpected address.");
  const headers = new Headers(init.headers);
  headers.set("Origin", SITE);
  headers.set("CF-Connecting-IP", scope.ip);
  const request = new Request(SITE + input, { method: init.method, headers, body: init.body, signal: init.signal });
  return track(worker.fetch(request, scope.env)).then((response) => {
    scope.status = response.status;
    return response;
  });
};

/** What one visitor gets, through the same code the page runs, including its 4 second switch to rules. */
export async function visit({ env, provider, ip = "192.0.2.1", source = SOURCE }) {
  const scope = { env, provider, ip, status: undefined };
  const start = performance.now();
  const result = await context.run(scope, () => startReading(source).result);
  const notice = result.mode === "ai" ? copy.byAi : copy.byRules + (result.reason ? copy.because + result.reason : "") + ".";
  return { ...result, notice, status: scope.status, ms: performance.now() - start };
}

/** A direct call to the Worker, the way a script or another site would reach it. */
export async function call({ env, provider, path = "/api/extract", method = "POST", headers = {}, body, ip = "192.0.2.1", duplex }) {
  const merged = { "Content-Type": "application/json", Origin: SITE, "CF-Connecting-IP": ip, ...headers };
  for (const [name, value] of Object.entries(merged)) if (value === null) delete merged[name];
  const request = new Request(SITE + path, { method, headers: merged, body, ...(duplex ? { duplex } : {}) });
  return context.run({ env, provider, ip }, () => track(worker.fetch(request, env)));
}
