// Failure drills against the real Worker, counter and page reading code. The AI provider is fake.
import { DUMMY_KEY, SITE, SOURCE, answer, call, counters, logs, print, running, sleep, visit, workerEnv } from "./env.mjs";

let failed = 0;
let total = 0;
async function drill(name, run) {
  total++;
  try {
    const { sees, checks } = await run();
    const broken = Object.entries(checks).filter(([, ok]) => !ok).map(([label]) => label);
    if (broken.length) failed++;
    print(`${broken.length ? "FAIL" : "PASS"}  ${name}\n      ${sees}${broken.length ? `\n      broken: ${broken.join("; ")}` : ""}`);
  } catch (error) {
    failed++;
    print(`FAIL  ${name}\n      drill crashed: ${error.message}`);
  }
}

/** A visitor during a fault: a brief from rules, with the right notice. */
async function visitorDrill({ provider, env = {}, store = counters(), reason, calls, status, maxMs = 3000, binding }) {
  let made = 0;
  const workerBindings = workerEnv(store, { ...env, ...(binding ? { COUNTERS: binding } : {}) });
  const result = await visit({ env: workerBindings, provider: (url, init) => { made++; return provider(url, init); } });
  return {
    sees: `"${result.notice}" with ${result.points.length} points after ${(result.ms / 1000).toFixed(1)} s (HTTP ${result.status ?? "none yet"}, ${made} AI calls)`,
    checks: {
      "brief from rules": result.mode === "rules" && result.points.length > 0,
      [`notice says "${reason}"`]: result.reason === reason,
      [`${calls} AI calls`]: made === calls,
      ...(status ? { [`HTTP ${status}`]: result.status === status } : {}),
      [`answered within ${maxMs} ms`]: result.ms < maxMs,
    },
  };
}
const status = (code) => async () => new Response(null, { status: code });
const never = (_url, { signal }) => sleep(60_000, signal);
const body = (text) => JSON.stringify({ text });

await drill("Healthy baseline", async () => {
  const result = await visit({ env: workerEnv(counters()), provider: async () => answer() });
  return { sees: `"${result.notice}" (HTTP ${result.status})`, checks: { "read by AI": result.mode === "ai" && result.status === 200 } };
});
await drill("Provider slow (never answers)", () => visitorDrill({ provider: never, reason: "AI took too long", calls: 1, maxMs: 12_800 }));
await drill("Provider slow: the Worker gives up by itself at 18 s", async () => {
  const start = performance.now();
  const response = await call({ env: workerEnv(counters()), provider: never, body: body(SOURCE) });
  const data = await response.json();
  const seconds = (performance.now() - start) / 1000;
  return {
    sees: `HTTP ${response.status}, mode ${data.mode}, problem ${data.problem} after ${seconds.toFixed(1)} s`,
    checks: { "answers with rules": data.mode === "rules" && data.problem === "timeout", "within 19 s": seconds < 19 },
  };
});
await drill("Provider 429 (rate limited)", () => visitorDrill({ provider: status(429), reason: "AI is busy", calls: 3, status: 429 }));
await drill("Provider 503", () => visitorDrill({ provider: status(503), reason: "AI is busy", calls: 3, status: 503 }));
await drill("Provider unreachable", () => visitorDrill({ provider: async () => { throw new TypeError("connect failed"); }, reason: "AI is busy", calls: 1, status: 503 }));
await drill("Provider sends broken JSON", () => visitorDrill({ provider: async () => answer("{ broken"), reason: "AI was unavailable", calls: 2, status: 502 }));
await drill("Provider sends half an answer", () => visitorDrill({
  provider: async () => new Response('{"candidates":[{"content":{"parts":[{"text":"{\\"points\\":[{', { headers: { "Content-Type": "application/json" } }),
  reason: "AI was unavailable", calls: 1, status: 502,
}));
await drill("Provider connection drops mid-answer", () => visitorDrill({
  provider: async () => new Response(new ReadableStream({ start(stream) { stream.error(new TypeError("reset")); } })),
  reason: "AI was unavailable", calls: 1, status: 502,
}));
for (const [name, binding] of [
  ["Counter down (errors)", { idFromName: (key) => key, get: () => ({ fetch: async () => new Response("secret detail", { status: 500 }) }) }],
  ["Counter down (unreachable)", { idFromName: (key) => key, get: () => ({ fetch: async () => { throw new Error("secret detail"); } }) }],
]) {
  await drill(name, () => visitorDrill({ provider: async () => answer(), binding, reason: "AI is busy", calls: 0, status: 503 }));
}
await drill("Missing key", () => visitorDrill({ provider: async () => answer(), env: { GEMINI_API_KEY: "" }, reason: "AI isn't set up here", calls: 0, status: 503 }));
await drill("Off switch (AI_OFF=1)", () => visitorDrill({ provider: async () => answer(), env: { AI_OFF: "1" }, reason: "AI is switched off", calls: 0, status: 200 }));
await drill("Daily budget used up", () => visitorDrill({ provider: async () => answer(), env: { AI_DAILY_BUDGET_USD: "0" }, reason: "today's AI budget is used up", calls: 0, status: 200 }));

let provided = 0;
const counting = async () => { provided++; return answer(); };
async function refused(name, cases) {
  await drill(name, async () => {
    provided = 0;
    const seen = [];
    const checks = {};
    for (const [label, expected, code, options] of cases) {
      const response = await call({ env: workerEnv(counters()), provider: counting, body: body(SOURCE), ...options });
      const text = await response.text();
      seen.push(`${label}: ${response.status} ${text}`);
      checks[`${label} gets ${expected} ${code}`] = response.status === expected && text === JSON.stringify({ error: code });
    }
    checks["no AI call"] = provided === 0;
    return { sees: seen.join(" | "), checks };
  });
}
const big = body("x".repeat(40_000));
await refused("Huge body", [
  ["declared length", 413, "body-too-large", { body: big, headers: { "Content-Length": String(big.length) } }],
  ["no length, streamed", 413, "body-too-large", { duplex: "half", body: new ReadableStream({ start(stream) {
    for (let i = 0; i < 5; i++) stream.enqueue(new TextEncoder().encode("x".repeat(10_000)));
    stream.close();
  } }) }],
  ["9,001 characters", 400, "invalid-text", { body: body("a".repeat(9001)) }],
]);
await refused("Wrong origin", [
  ["other site", 403, "forbidden-origin", { headers: { Origin: "https://evil.example" } }],
  ["no Origin", 403, "forbidden-origin", { headers: { Origin: null } }],
  ["cross-site fetch", 403, "forbidden-origin", { headers: { "Sec-Fetch-Site": "cross-site" } }],
  ["form post", 415, "unsupported-media-type", { headers: { "Content-Type": "text/plain" } }],
]);
await drill("Private details sent straight to the API", async () => {
  provided = 0;
  const response = await call({ env: workerEnv(counters()), provider: counting, body: body("Need a site. Mail me at priya@example.com") });
  const data = await response.json();
  return { sees: `HTTP ${response.status}, ${data.mode}, ${data.problem}`, checks: { "rules only": data.problem === "privacy-blocked", "no AI call": provided === 0 } };
});
await drill("One network asks 11 times in a minute", async () => {
  // A minute boundary would reset the count in the middle of the drill.
  if (60_000 - Date.now() % 60_000 < 3000) await sleep(60_000 - Date.now() % 60_000);
  const env = workerEnv(counters());
  let last;
  for (let i = 0; i < 11; i++) last = await visit({ env, provider: async () => answer() });
  return { sees: `11th: "${last.notice}" (HTTP ${last.status})`, checks: { "429 with rules": last.status === 429 && last.mode === "rules" && last.points.length > 0 } };
});
/** Stands in for the Workers rate limiting binding, which only Cloudflare provides. */
function limiter(limit) {
  const seen = new Map();
  return { limit: async ({ key }) => {
    seen.set(key, (seen.get(key) ?? 0) + 1);
    return { success: seen.get(key) <= limit };
  } };
}
const read = async (env, ip) => call({ env, provider: counting, body: body(SOURCE), ip });
const health = async (env) => (await call({ env, provider: counting, path: "/api/health", method: "GET" })).json();
/** Counts reset on the minute and the hour, which would spoil a drill that fills one. */
async function clearOfBoundary(length, room) {
  const left = length - Date.now() % length;
  if (left < room) await sleep(left);
}

await drill("One network floods the API with junk", async () => {
  const store = counters();
  const env = workerEnv(store, { API_LIMIT: limiter(60) });
  const statuses = [];
  let retry;
  for (let i = 0; i < 500; i++) {
    const response = await call({ env, provider: counting, path: i % 2 ? "/api/junk" : "/api/extract", body: "{", method: "POST" });
    statuses.push(response.status);
    if (response.status === 429) retry = response.headers.get("retry-after");
    await response.text();
  }
  const refusedCount = statuses.filter((code) => code === 429).length;
  return {
    sees: `${refusedCount} of 500 refused with Retry-After ${retry}, ${store.ops.requests} counter requests`,
    checks: { "440 refused": refusedCount === 440, "says when to come back": Number(retry) >= 1, "storage untouched": store.ops.requests === 0 },
  };
});
await drill("Many networks try to burn the whole day in one burst", async () => {
  await clearOfBoundary(3_600_000, 20_000);
  provided = 0;
  const store = counters();
  const env = workerEnv(store);
  let last;
  for (let i = 0; i < 600; i++) {
    last = await read(env, `10.1.${i >> 8}.${i & 255}`);
    await last.clone().text();
  }
  const text = await last.text();
  return {
    sees: `${provided} AI calls from 600 networks, then ${last.status} ${text} with Retry-After ${last.headers.get("retry-after")}; day count ${store.count("daily")}`,
    checks: {
      "100 AI calls": provided === 100, "the day keeps 400": store.count("daily") === 100,
      "back within the hour": Number(last.headers.get("retry-after")) <= 3600,
      "health says ai:false": (await health(env)).ai === false,
    },
  };
});
await drill("Budget refusals give the slots back, except the minute", async () => {
  await clearOfBoundary(60_000, 5_000);
  provided = 0;
  const store = counters();
  const env = workerEnv(store, { AI_DAILY_BUDGET_USD: "0" });
  const statuses = [];
  for (let i = 0; i < 30; i++) {
    const response = await read(env, "192.0.2.1");
    statuses.push(response.status);
    await response.text();
  }
  const day = store.names().filter((name) => name.startsWith("visitor-daily")).map((name) => store.count(name));
  return {
    sees: `${statuses.filter((code) => code === 200).length} rules answers then 429; visitor day ${day}, shared day ${store.count("daily")}, hour ${store.count("hourly")}`,
    checks: {
      "minute limit still holds at 10": statuses.filter((code) => code === 200).length === 10,
      "no day slot kept": day.every((count) => count === 0) && store.count("daily") === 0 && store.count("hourly") === 0,
      "no AI call": provided === 0,
    },
  };
});
await drill("Health tells the truth and cannot hammer storage", async () => {
  const store = counters();
  const env = workerEnv(store);
  for (let i = 0; i < 200; i++) await health(env);
  const spentOut = await health(workerEnv(counters(), { AI_DAILY_BUDGET_USD: "0" }));
  const down = await health(workerEnv(counters(), { COUNTERS: { idFromName: (key) => key, get: () => ({ fetch: async () => { throw new Error("secret detail"); } }) } }));
  return {
    sees: `200 checks made ${store.ops.requests} counter reads; no budget: ai ${spentOut.ai}; counter down: ai ${down.ai}`,
    checks: { "at most 6 reads": store.ops.requests <= 6, "no budget is ai:false": spentOut.ai === false, "counter down is ai:false": down.ai === false },
  };
});
await drill("Security headers on pages and API", async () => {
  const env = workerEnv(counters());
  const responses = [
    await call({ env, provider: counting, path: "/", method: "GET" }),
    await call({ env, provider: counting, path: "/api/health", method: "GET" }),
    await call({ env, provider: counting, path: "/api/nothing", method: "GET" }),
  ];
  const needed = { "content-security-policy": /default-src 'none'.*frame-ancestors 'none'/, "x-content-type-options": /nosniff/, "x-frame-options": /DENY/, "referrer-policy": /no-referrer/, "permissions-policy": /camera=\(\)/, "cross-origin-embedder-policy": /credentialless/, "cross-origin-resource-policy": /same-origin/ };
  const checks = Object.fromEntries(Object.entries(needed).map(([name, pattern]) => [name, responses.every((r) => pattern.test(r.headers.get(name) ?? ""))]));
  checks["no CORS allowance"] = responses.every((r) => !r.headers.has("access-control-allow-origin"));
  checks["API answers are not cached"] = responses.slice(1).every((r) => r.headers.get("cache-control") === "no-store");
  return { sees: `checked ${responses.map((r) => r.status).join(", ")} from ${SITE}`, checks };
});
while (running.size) await Promise.allSettled([...running]);
await drill("Logs from all drills above", async () => {
  const all = logs.join("\n");
  const leaks = ["bakery", "one-page", "priya", "example.com", "192.0.2.", DUMMY_KEY, "secret detail", "evil.example"].filter((word) => all.includes(word));
  return { sees: `${logs.length} log lines searched for message text, IP, key and error detail`, checks: { [`nothing leaked (${leaks.join(", ") || "none"})`]: logs.length > 0 && !leaks.length } };
});

print(`\n${total - failed} of ${total} drills passed. Fake provider, fake storage, real code; not run on Cloudflare.`);
process.exit(failed ? 1 : 0);
