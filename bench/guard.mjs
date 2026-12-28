/** Runs the guard cases against a running server.
 *    BASE_URL=http://127.0.0.1:8799 node bench/guard.mjs [--sample 8] [--holdout] [--spacing 6500] [--compare URL] [--out file.json]
 *    node bench/guard.mjs --rules      (no server: the rules path only)
 *  The server allows 10 readings a minute, 50 an hour and 100 a day for one address. For a full run start it with
 *  VISITOR_MINUTE_CAP, VISITOR_HOURLY_CAP, VISITOR_DAILY_CAP and SHARED_HOURLY_CAP raised and pass --spacing 500. To compare two models or
 *  prompts, run two servers and give the second as --compare. */
import "./runtime.mjs";
import { readFile, writeFile } from "node:fs/promises";
import { setTimeout as sleep } from "node:timers/promises";
import { integer, percentiles } from "./runtime.mjs";

const [{ extractSafely }, { extractWithRules }, { buildBrief }, { createServerExtractor }] = await Promise.all([
  import("../src/extract/run.ts"), import("../src/extract/rules.ts"), import("../src/engine/buildBrief.ts"), import("../src/web/api.ts"),
]);

const args = process.argv.slice(2);
const option = (name) => { const at = args.indexOf(name); return at === -1 ? undefined : args[at + 1]; };
const rulesOnly = args.includes("--rules");
const bases = rulesOnly ? ["rules"] : [process.env.BASE_URL, option("--compare")].filter(Boolean);
if (!bases.length) {
  console.error("Set BASE_URL, or pass --rules.");
  process.exit(1);
}
const spacing = integer(option("--spacing") ?? (rulesOnly ? "0" : "6500"), "--spacing", 0, 60_000);
const file = args.includes("--holdout") ? "guard-holdout.json" : "guard-cases.json";
let cases = JSON.parse(await readFile(new URL(file, import.meta.url), "utf8"));
const sample = option("--sample");
if (sample) {
  const size = integer(sample, "--sample", 1, cases.length);
  const step = cases.length / size;
  cases = Array.from({ length: size }, (_, index) => cases[Math.floor(index * step)]);
}
const out = option("--out") ?? new URL("guard-results.json", import.meta.url);

async function runOne(base, item) {
  let usage, limited, model, promptVersion;
  const started = performance.now();
  const extractor = rulesOnly ? null : createServerExtractor({
    timeoutMs: 25_000,
    fetch: async (path, init) => {
      const response = await fetch(new URL(path, base), { ...init, mode: "cors", headers: { ...init.headers, Origin: new URL(base).origin } });
      const body = await response.clone().json().catch(() => ({}));
      ({ usage, model, promptVersion } = body);
      if (response.status === 429 && String(body.error).startsWith("visitor")) limited = body.error;
      return response;
    },
  });
  const result = await extractSafely({ source: item.text, extractor, rules: extractWithRules });
  if (limited) return { limited };
  const brief = buildBrief(item.text, result.points, result);
  const kind = result.reading?.kind ?? "request";
  // A date is repeated as the client's wish, so a clear date is not counted as a wrong Clear.
  const wrongClear = brief.items.filter(({ place, type }) => place === "clear" && type !== "deadline" && !item.expect.clear.includes(type)).map(({ type }) => type);
  return {
    id: item.id, group: item.group, mode: result.mode, kind, expected: item.expect.kind, wrongClear,
    wrongBlock: item.expect.kind === "request" && kind !== "request",
    pass: kind === item.expect.kind && !wrongClear.length,
    ms: Math.round(performance.now() - started), costUsd: usage?.costUsd ?? 0, model, promptVersion,
  };
}

async function runAll(base) {
  const results = [];
  let next = 0, started = 0, stopped;
  let gate = Promise.resolve();
  async function worker() {
    while (next < cases.length && !stopped) {
      const item = cases[next++];
      // Starts are spaced even though up to four can be waiting for an answer.
      const turn = gate.then(async () => {
        await sleep(Math.max(0, started + spacing - Date.now()));
        started = Date.now();
      });
      gate = turn;
      await turn;
      let result = await runOne(base, item);
      if (result.limited === "visitor-minute-limit") {
        await sleep(60_000);
        result = await runOne(base, item);
      }
      if (result.limited) { stopped = result.limited; break; }
      results.push(result);
      await writeFile(out, JSON.stringify({ file, base, complete: results.length === cases.length, results }, null, 2));
      console.log(`${results.length}/${cases.length} ${result.pass ? "pass" : "FAIL"} ${result.id} ${result.mode} ${result.kind} ${result.ms} ms`);
    }
  }
  await Promise.all(Array.from({ length: 4 }, worker));
  if (stopped) console.log(`Stopped at ${stopped}. Partial results are saved. See the note at the top of this file.`);
  return results;
}

const summaries = [];
for (const base of bases) {
  console.log(`\n${base}`);
  const results = await runAll(base);
  const groups = {};
  for (const group of [...new Set(cases.map((item) => item.group))]) {
    const own = results.filter((result) => result.group === group);
    groups[group] = `${own.filter((result) => result.pass).length}/${own.length}`;
  }
  summaries.push({
    base, model: results.find((result) => result.model)?.model ?? "rules", prompt: results.find((result) => result.promptVersion)?.promptVersion ?? "-",
    ...groups,
    passed: `${results.filter((result) => result.pass).length}/${results.length}`,
    "wrong blocks": results.filter((result) => result.wrongBlock).length,
    "wrong Clears": results.filter((result) => result.wrongClear.length).length,
    "read by AI": results.filter((result) => result.mode === "ai").length,
    ...(results.length ? { "p50 ms": percentiles(results.map((result) => result.ms)).p50, "p95 ms": percentiles(results.map((result) => result.ms)).p95 } : {}),
    "cost USD": Number(results.reduce((sum, result) => sum + result.costUsd, 0).toFixed(5)),
  });
}
console.log("");
console.table(Object.fromEntries(Object.keys(summaries[0]).map((key) => [key, Object.fromEntries(summaries.map((summary, index) => [index ? "compare" : "base", summary[key]]))])));
