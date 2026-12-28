// Local simulation: 10, 100 and 1,000 visitors, then a flood from many computers. No network, no real AI, no real Cloudflare.
// node ops/load.mjs [--delay=1500] [--p429=3] [--p503=2] [--badjson=1] [--slow=2] [--budget=1]
import { parseArgs } from "node:util";
import { SOURCE, answer, call, counters, logs, model, print, running, sleep, spend, visit, workerEnv } from "./env.mjs";

const { values } = parseArgs({ options: Object.fromEntries(Object.entries({
  delay: "1500", p429: "3", p503: "2", badjson: "1", slow: "2", budget: "1",
}).map(([name, value]) => [name, { type: "string", default: value }])) });
const set = Object.fromEntries(Object.entries(values).map(([name, value]) => {
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) throw new Error(`--${name} must be a number, 0 or more`);
  return [name, number];
}));
const PARALLEL = 100;
const OUTPUT_TOKENS = 300;
const price = { input: 0.3, output: 2.5 }; // gemini-3.5-flash-lite, the Worker's default
const HOUR = 3_600_000;

// Seeded, so two runs draw the same failures.
function random(seed) {
  return () => {
    seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The fake provider also keeps its own bill, to check the Worker's spend counter against. */
function fakeProvider(seed) {
  const next = random(seed);
  const bill = { calls: 0, microUsd: 0, worstReservation: 0 };
  const fetch = async (_url, init) => {
    bill.calls++;
    const bytes = new TextEncoder().encode(init.body).length;
    const reserved = Math.ceil(Math.ceil(bytes / 3) * price.input + model.MAX_OUTPUT_TOKENS * price.output);
    bill.worstReservation = Math.max(bill.worstReservation, reserved);
    const draw = next() * 100;
    const slow = draw < set.slow;
    try {
      await sleep(slow ? 8000 : set.delay * (0.5 + next()), init.signal);
    } catch (reason) {
      bill.microUsd += reserved; // An abandoned call may still be billed, so the Worker keeps the reservation.
      throw reason;
    }
    let edge = set.slow;
    if (!slow && draw < (edge += set.p429)) return new Response(null, { status: 429 });
    if (!slow && draw < (edge += set.p503)) return new Response(null, { status: 503 });
    const input = Math.ceil(bytes / 4);
    bill.microUsd += Math.ceil(input * price.input + OUTPUT_TOKENS * price.output);
    const usage = { promptTokenCount: input, candidatesTokenCount: OUTPUT_TOKENS };
    return !slow && draw < edge + set.badjson ? answer("{ broken", usage) : answer(undefined, usage);
  };
  return { fetch, bill };
}

/** Many computers at once, each under its own limits: half send real reads, half junk. */
async function flood(networks, each) {
  const store = counters();
  const provider = fakeProvider(7);
  const perNetwork = new Map();
  const env = workerEnv(store, { API_LIMIT: { limit: async ({ key }) => {
    perNetwork.set(key, (perNetwork.get(key) ?? 0) + 1);
    return { success: perNetwork.get(key) <= 60 };
  } } });
  const statuses = {};
  const started = performance.now();
  let next = 0;
  await Promise.all(Array.from({ length: PARALLEL }, async () => {
    while (next < networks * each) {
      const index = next++;
      const network = index % networks;
      const junk = network % 2 === 1;
      const response = await call({
        env, provider: provider.fetch, ip: `10.2.${network >> 8}.${network & 255}`,
        path: junk ? "/api/junk" : "/api/extract", body: JSON.stringify({ text: SOURCE }),
      });
      await response.text();
      statuses[response.status] = (statuses[response.status] ?? 0) + 1;
    }
  }));
  while (running.size) await Promise.allSettled([...running]);
  const wrong = [];
  if (provider.bill.calls > 100 * 3) wrong.push("flood: more than 100 reads reached the provider");
  if (store.count("daily") > 100) wrong.push("flood: took more than an hour's share of the day");
  if (store.count(spend.SPEND_KEY) > 3_000_000) wrong.push("flood: spent past the ceiling");
  print(`\nFLOOD: ${networks * each} requests from ${networks} networks in ${((performance.now() - started) / 1000).toFixed(1)} s. Answers: ${Object.entries(statuses).map(([code, n]) => `HTTP ${code} ${n}`).join(", ")}.`);
  print(`  Shared day used ${store.count("daily")} of 500, ${provider.bill.calls} AI calls, ${store.ops.requests} counter requests, ${store.ops.writes} rows written.`);
  return wrong;
}

const percentile = (sorted, p) => Math.round(sorted[Math.ceil(sorted.length * p) - 1]);

async function scenario(label, visitors, { budget = set.budget, oneNetwork = false, hourly = 100 } = {}) {
  const store = counters();
  const provider = fakeProvider(visitors);
  const env = workerEnv(store, { AI_DAILY_BUDGET_USD: String(budget), SHARED_HOURLY_CAP: String(hourly) });
  logs.length = 0;
  const hour = Math.floor(Date.now() / HOUR) * HOUR;
  const results = [];
  let next = 0;
  const started = performance.now();
  await Promise.all(Array.from({ length: Math.min(PARALLEL, visitors) }, async () => {
    while (next < visitors) {
      const index = next++;
      const ip = oneNetwork ? "198.51.100.7" : `10.${index >> 16 & 255}.${index >> 8 & 255}.${index & 255}`;
      results.push(await visit({ env, provider: provider.fetch, ip, source: SOURCE }));
    }
  }));
  const seconds = (performance.now() - started) / 1000;
  while (running.size) await Promise.allSettled([...running]);

  const outcomes = {};
  let returned = 0; // Slots given back: the budget said no before any AI call.
  for (const line of logs) {
    const { outcome, attempts } = JSON.parse(line);
    outcomes[outcome] = (outcomes[outcome] ?? 0) + 1;
    if ((outcome === "spend-ceiling" || outcome === "spend-unknown") && attempts === 0) returned++;
  }
  const ms = results.map((result) => result.ms).sort((a, b) => a - b);
  const ai = results.filter((result) => result.mode === "ai").length;
  const share = (n) => `${Math.round(100 * n / visitors)}%`;

  // Counts that must hold whatever happens.
  const wrong = [];
  const check = (name, ok) => { if (!ok) wrong.push(name); };
  const names = store.names();
  const perVisitor = names.filter((name) => name.startsWith("visitor-")).map((name) => store.count(name));
  check("every visitor has a brief", results.length === visitors && results.every((result) => result.points.length > 0));
  check("one log line per request", logs.length === visitors);
  check("shared daily count at most 500", store.count("daily") <= 500);
  check("shared hourly count within its cap", store.count("hourly") <= hourly);
  const passedVisitorCaps = visitors - (outcomes["visitor-minute-limit"] ?? 0) - (outcomes["visitor-daily-limit"] ?? 0);
  const admitted = passedVisitorCaps - (outcomes["shared-daily-limit"] ?? 0) - (outcomes["shared-hourly-limit"] ?? 0);
  check("shared daily count matches admitted requests, less the slots given back", store.count("daily") === admitted - returned);
  check("visitor counts within caps", perVisitor.every((count) => count <= 100));
  check(`spend counter ${store.count(spend.SPEND_KEY)} matches provider bill ${provider.bill.microUsd}`, store.count(spend.SPEND_KEY) === provider.bill.microUsd);
  check("spend within ceiling", store.count(spend.SPEND_KEY) <= budget * 1_000_000);
  // An hour boundary would reset counters in the middle of a run.
  check("run stayed inside one UTC hour", hour === Math.floor(Date.now() / HOUR) * HOUR);

  return {
    wrong, outcomes, bill: provider.bill,
    row: {
      scenario: label, visitors, "p50 ms": percentile(ms, 0.5), "p95 ms": percentile(ms, 0.95), "p99 ms": percentile(ms, 0.99),
      AI: share(ai), rules: share(visitors - ai), "AI calls": provider.bill.calls,
      "spend USD": Number((store.count(spend.SPEND_KEY) / 1e6).toFixed(4)),
      "writes/read": Number(((store.ops.writes + store.ops.alarms) / visitors).toFixed(1)),
      "wrong counts": wrong.length, "run s": Number(seconds.toFixed(1)),
    },
  };
}

const started = performance.now();
print("SIMULATED: AI provider, its delays and failures, tokens, Cloudflare runtime and counter storage.");
print("MEASURED on this computer: time through the real page code, Worker and counter code, and the counts.");
print(`Assumed: delay ${set.delay} ms +/- 50%, ${set.slow}% of calls take 8 s, 429 ${set.p429}%, 503 ${set.p503}%, broken JSON ${set.badjson}%, ${OUTPUT_TOKENS} output tokens.`);
print(`At most ${PARALLEL} visitors are in flight at once; 1,000 runs as a queue of ${PARALLEL}. Daily AI budget: $${set.budget}.`);
const runs = [
  await scenario("10 at once", 10),
  await scenario("100 at once", 100),
  await scenario("1000, 100 in flight", 1000),
  await scenario("100 on one network", 100, { oneNetwork: true }),
  await scenario("1000, budget $50, no hourly cap", 1000, { budget: 50, hourly: 500 }),
];
const columns = Object.keys(runs[0].row);
const widths = columns.map((name) => Math.max(name.length, ...runs.map((run) => String(run.row[name]).length)));
const line = (cells) => cells.map((cell, i) => String(cell).padEnd(widths[i])).join(" | ");
print();
print(line(columns));
print(line(widths.map((width) => "-".repeat(width))));
for (const run of runs) print(line(columns.map((name) => run.row[name])));
print("\nHow each request ended (Worker log outcome):");
for (const run of runs) print(`  ${run.row.scenario}: ${Object.entries(run.outcomes).map(([name, n]) => `${name} ${n}`).join(", ")}`);
const reservation = Math.max(...runs.map((run) => run.bill.worstReservation));
print(`\nCALCULATED: each call in flight holds $${(reservation / 1e6).toFixed(4)} of the budget, so $${set.budget} allows ${Math.floor(set.budget * 1e6 / reservation)} calls in flight at once. More than that get rules.`);
// Cloudflare's free plan allows 10 ms of CPU for each request, so the Worker's own work is timed too.
async function cpu(length, extra) {
  const text = "Need a website with a booking form and photos. ".repeat(200).slice(0, length);
  const env = () => workerEnv(counters(), extra);
  const provider = async () => answer();
  const run = () => call({ env: env(), provider, body: JSON.stringify({ text }) }).then((response) => response.text());
  for (let i = 0; i < 20; i++) await run();
  const before = process.cpuUsage();
  for (let i = 0; i < 100; i++) await run();
  const used = process.cpuUsage(before);
  return ((used.user + used.system) / 1000 / 100).toFixed(1);
}
print(`MEASURED CPU per request on this computer, not on Cloudflare (100 runs, fake provider answers at once):`);
for (const length of [500, 6000]) print(`  ${length} characters: AI path ${await cpu(length)} ms, rules path ${await cpu(length, { AI_OFF: "1" })} ms`);
const floodWrong = await flood(2000, 10);
const failures = [...runs.flatMap((run) => run.wrong.map((name) => `${run.row.scenario}: ${name}`)), ...floodWrong];
for (const failure of failures) print(`WRONG COUNT ${failure}`);
print(`${failures.length ? "FAIL" : "PASS"}: ${failures.length} wrong counts. Total ${((performance.now() - started) / 1000).toFixed(1)} s.`);
process.exit(failures.length ? 1 : 0);
