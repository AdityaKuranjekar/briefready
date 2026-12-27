import "./runtime.mjs";
import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import { integer, percentiles } from "./runtime.mjs";
const [{ handle }, { createMemoryCounter }, { DEFAULT_TIMEOUT_MS }, { extractSafely },
  { extractWithRules }, { createServerExtractor }] = await Promise.all([
  import("../src/server/handle.ts"), import("../src/server/counter.ts"), import("../src/extract/model.ts"),
  import("../src/extract/run.ts"), import("../src/extract/rules.ts"), import("../src/web/api.ts"),
]);

const delayMs = integer(process.argv[2] ?? "5", "delay ms", 0, 1000);
const rates = (process.argv[3] ?? "0,5,30").split(",").map((value) => integer(value, "error percent", 0, 100));
const url = "https://bench.invalid/api/extract";
const source = "Need a one-page site. We'll send photos. Orders on WhatsApp.";
const env = { GEMINI_API_KEY: "fake-key" };
const now = Date.UTC(2026, 0, 1);
const good = JSON.stringify([{ type: "pages", title: "One-page site", quote: "one-page site",
  settles: [{ decisionId: "pages.list", quote: "one-page site" }] }]);
const generated = (text) => Response.json({ candidates: [{ content: { parts: [{ text }] } }] });
const errors = ["503", "timeout", "bad-json", "429"];
const targetStatus = { ok: 200, "503": 503, timeout: 504, "bad-json": 502, "429": 429 };

async function request(deps, visitor) {
  const start = performance.now();
  let status;
  const extractor = createServerExtractor({
    fetch: async (_path, init) => {
      const headers = new Headers(init.headers);
      headers.set("x-bench-visitor", visitor);
      headers.set("Origin", new URL(url).origin);
      const response = await handle(new Request(url, { ...init, headers }), env, deps);
      status = response.status;
      return response;
    },
  });
  const result = await extractSafely({ source, extractor, rules: extractWithRules });
  assert.ok(result.points.length);
  return { status, fallback: result.mode === "rules", ms: performance.now() - start };
}

function modelFor(outcome, attempts, visitor) {
  return async (_url, { signal }) => {
    attempts.set(visitor, (attempts.get(visitor) ?? 0) + 1);
    if (delayMs) await delay(delayMs, undefined, { signal });
    if (outcome === "timeout") throw new DOMException("Simulated upstream timeout", "AbortError");
    if (outcome === "bad-json") return generated("{ malformed");
    if (outcome === "429" || outcome === "503") return new Response(null, { status: Number(outcome) });
    return generated(good);
  };
}

console.log(`Latency includes handle, response parsing and client fallback. Fake delay ${delayMs} ms per attempt.`);
console.log("Matrix timeouts simulate AbortError. A separate request exercises the real deadline.");
const matrix = [];
for (const concurrency of [1, 10, 50, 200]) {
  for (const rate of rates) {
    const samples = Math.max(100, concurrency);
    const counter = createMemoryCounter();
    const attempts = new Map();
    const results = [];
    let failures = 0;
    for (let start = 0; start < samples; start += concurrency) {
      const batch = Array.from({ length: Math.min(concurrency, samples - start) }, async (_, offset) => {
        const index = start + offset;
        // Spread an exact number of failures across the run deterministically.
        const fail = Math.floor((index + 1) * rate / 100) > Math.floor(index * rate / 100);
        const outcome = fail ? errors[failures++ % errors.length] : "ok";
        const visitor = String(index);
        const result = await request({
          counter, now: () => now, visitorKey: (req) => req.headers.get("x-bench-visitor"),
          fetch: modelFor(outcome, attempts, visitor),
        }, visitor);
        assert.equal(result.status, targetStatus[outcome]);
        assert.equal(result.fallback, fail);
        assert.equal(attempts.get(visitor), outcome === "bad-json" ? 2 : 1);
        return result;
      });
      results.push(...await Promise.all(batch));
    }
    const statuses = {};
    for (const { status } of results) statuses[status] = (statuses[status] ?? 0) + 1;
    matrix.push({ concurrency, errorsPct: rate, n: results.length, ...percentiles(results.map(({ ms }) => ms)),
      statuses: JSON.stringify(statuses), fallbackPct: 100 * results.filter(({ fallback }) => fallback).length / results.length });
  }
}
console.table(matrix);

async function proveLimit(visitors, count, reset, cap) {
  const attempts = new Map();
  const deps = { counter: createMemoryCounter(), visitorKey: (req) => req.headers.get("x-bench-visitor"),
    now: () => now, fetch: modelFor("ok", attempts, "limiter") };
  const results = await Promise.all(Array.from({ length: count }, (_, index) => request(deps, visitors(index))));
  const admitted = results.filter(({ status }) => status === 200).length;
  const blocked = results.filter(({ status, fallback }) => status === 429 && fallback).length;
  assert.equal(admitted, cap);
  assert.equal(blocked, count - cap);
  assert.equal(attempts.get("limiter"), cap);
  deps.now = () => now + reset;
  assert.equal((await request(deps, visitors(0))).status, 200);
  console.log(`${cap} cap: ${admitted} admitted, ${blocked} blocked, ${cap} provider calls before reset; next window admitted`);
}

await proveLimit(() => "one-visitor", 200, 60_000, 10);
await proveLimit((index) => String(index), 600, 86_400_000, 500);

const timeoutDeps = (fetch) => ({ counter: createMemoryCounter(), visitorKey: () => "timer", fetch });
let providerReleased = false;
const [aborted, late] = await Promise.all([
  request(timeoutDeps(async (_url, { signal }) => {
    await delay(DEFAULT_TIMEOUT_MS + 1000, undefined, { signal });
    throw new Error("Deadline did not abort provider");
  }), "timer"),
  request(timeoutDeps(async () => {
    await delay(DEFAULT_TIMEOUT_MS + 500);
    providerReleased = true;
    return generated(good);
  }), "timer").then((result) => ({ ...result, waitedForProvider: providerReleased })),
]);
assert.equal(aborted.status, 504);
assert.equal(aborted.fallback, true);
console.log("Real deadline with cooperative provider:", aborted);
console.log("Real deadline with provider ignoring abort (expected 504 + fallback before provider release):", late);
if (late.status !== 504 || !late.fallback || late.waitedForProvider) process.exitCode = 1;
