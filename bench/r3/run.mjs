import "../runtime.mjs";
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { aggregateResults, formatTable, scoreCase, splitCases, validateCases } from "./lib.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const CASES_PATH = join(HERE, "cases.json");
const LOCKED_LOG_PATH = join(HERE, "locked-log.json");
const RESULTS_DIR = join(HERE, "results");

function parseArgs(argv) {
  const opts = { mode: "rules", url: "", split: "dev", locked: false, provider: "", concurrency: 1 };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--mode") opts.mode = argv[++i] ?? "";
    else if (arg === "--url") opts.url = argv[++i] ?? "";
    else if (arg === "--split") opts.split = argv[++i] ?? "";
    else if (arg === "--locked") opts.locked = true;
    else if (arg === "--provider") opts.provider = argv[++i] ?? "";
    else if (arg === "--concurrency") opts.concurrency = Number(argv[++i]);
    else {
      console.error(`Unknown argument: ${arg}`);
      process.exit(1);
    }
  }
  if (opts.mode !== "rules" && opts.mode !== "live") {
    console.error("--mode must be 'rules' or 'live'");
    process.exit(1);
  }
  if (opts.split !== "dev" && opts.split !== "locked" && opts.split !== "all") {
    console.error("--split must be 'dev', 'locked', or 'all'");
    process.exit(1);
  }
  if ((opts.split === "locked" || opts.split === "all") && !opts.locked) {
    console.error("Refusing to run locked cases without --locked.");
    process.exit(1);
  }
  if (opts.mode === "live" && !opts.url) {
    console.error("--mode live requires --url <site>");
    process.exit(1);
  }
  if (!Number.isInteger(opts.concurrency) || opts.concurrency < 1 || opts.concurrency > 8) {
    console.error("--concurrency must be 1 to 8");
    process.exit(1);
  }
  if (opts.provider) {
    if (opts.mode !== "live" || !["gemini", "adaption"].includes(opts.provider)) {
      console.error("--provider must be 'gemini' or 'adaption', with --mode live");
      process.exit(1);
    }
    // The key is read from .dev.vars, so it may only go to the app on this computer.
    if (!["localhost", "127.0.0.1"].includes(new URL(opts.url).hostname)) {
      console.error("--provider only works with the local app");
      process.exit(1);
    }
  }
  return opts;
}

function recordLockedRun(opts, count) {
  const entries = existsSync(LOCKED_LOG_PATH) ? JSON.parse(readFileSync(LOCKED_LOG_PATH, "utf8")) : [];
  entries.push({
    timestamp: new Date().toISOString(),
    mode: opts.mode,
    split: opts.split,
    count,
    url: opts.mode === "live" ? opts.url : null,
    ...(opts.provider ? { provider: opts.provider } : {}),
  });
  writeFileSync(LOCKED_LOG_PATH, JSON.stringify(entries, null, 2) + "\n", "utf8");
}

function readKey(provider) {
  const name = `${provider.toUpperCase()}_API_KEY`;
  const path = join(HERE, "../../.dev.vars");
  const line = existsSync(path)
    ? readFileSync(path, "utf8")
        .split(/\r?\n/)
        .find((l) => l.trim().startsWith(`${name}=`))
    : undefined;
  const key = line
    ?.slice(line.indexOf("=") + 1)
    .trim()
    .replace(/^(["'])(.*)\1$/, "$2");
  if (!key) {
    console.error(`${name} is not in product/.dev.vars`);
    process.exit(1);
  }
  return key;
}

const TRIES = 4;

/** Reads one message with the app's own steps: guard, mask, server, checks. A refusal is tried again. */
async function readLive(siteUrl, message, extraHeaders, { extractSafely, extractWithRules, createServerExtractor }) {
  const { origin } = new URL(siteUrl);
  for (let attempt = 1; ; attempt++) {
    let model,
      failure,
      wait = 5 * attempt,
      again = false;
    const start = performance.now();
    const extractor = createServerExtractor({
      fetch: async (path, init) => {
        const response = await fetch(new URL(path, origin), {
          method: "POST",
          headers: { "Content-Type": "application/json", Origin: origin, ...extraHeaders },
          body: init.body,
          signal: init.signal,
        });
        const body = await response
          .clone()
          .json()
          .catch(() => ({}));
        model = body.model;
        if (!response.ok) {
          failure = `HTTP ${response.status}: ${body.error ?? "no reason given"}`;
          wait = Number(response.headers.get("Retry-After")) || wait;
          again = [429, 502, 503, 504].includes(response.status) && wait <= 60;
        }
        return response;
      },
    });
    const result = await extractSafely({ source: message, extractor, rules: extractWithRules });
    const elapsedMs = performance.now() - start;
    // No problem and no AI: the guard stopped the message before any call, as it does for a user.
    if (result.mode === "ai" || !result.problem || result.problem.startsWith("The model found nothing")) return { result, model, elapsedMs, attempts: attempt };
    if (!again || attempt === TRIES) throw new Error(failure ?? result.problem);
    await new Promise((done) => setTimeout(done, wait * 1000));
  }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const raw = JSON.parse(readFileSync(CASES_PATH, "utf8"));
  const errors = validateCases(raw);
  if (errors.length) {
    console.error("cases.json validation failed:\n" + errors.slice(0, 10).join("\n"));
    process.exit(1);
  }

  const { dev, locked } = splitCases(raw.cases);
  const selected = opts.split === "dev" ? dev : opts.split === "locked" ? locked : [...dev, ...locked];

  const extraHeaders = opts.provider ? { "X-Own-Key": readKey(opts.provider), "X-Own-Provider": opts.provider } : {};
  const app = {
    ...(await import("../../src/extract/run.ts")),
    ...(await import("../../src/extract/rules.ts")),
    ...(await import("../../src/web/api.ts")),
  };
  if (opts.mode === "live") {
    // One practice message first, so a dead key does not use up a locked run.
    const { result, model } = await readLive(opts.url, dev[0].message, extraHeaders, app);
    if (result.mode !== "ai") throw new Error("The practice message did not reach the AI");
    console.log(`Practice call answered by ${model}`);
  }

  if (opts.locked && (opts.split === "locked" || opts.split === "all")) {
    recordLockedRun(opts, selected.length);
  }

  if (opts.mode === "live") {
    console.log(`Live mode: making ${selected.length} calls to ${opts.url}`);
  }

  const [{ buildBrief }, { extractWithRules }, { mask }, { groupOf }] = await Promise.all([
    import("../../src/engine/buildBrief.ts"),
    import("../../src/extract/rules.ts"),
    import("../../src/privacy/mask.ts"),
    import("../../src/web/marks.ts"),
  ]);

  const rows = [];
  const liveErrors = [];
  const models = new Set();
  const stopped = [];
  const foundNothing = []; // The AI answered with no points, so the app used its rules. Scored, as a user would see it.
  let retries = 0;
  async function runCase(testCase, index) {
    const start = performance.now();
    const masked = mask(testCase.message);
    let brief;
    let elapsedMs;
    if (opts.mode === "rules") {
      const points = extractWithRules(testCase.message);
      brief = buildBrief(testCase.message, points);
    } else {
      try {
        const { result, model, ...timing } = await readLive(opts.url, testCase.message, extraHeaders, app);
        elapsedMs = timing.elapsedMs;
        if (result.mode === "ai") models.add(model);
        else (result.problem ? foundNothing : stopped).push(testCase.id);
        retries += timing.attempts - 1;
        const { points, work, questions, also, summary, reading } = result;
        const details = work || questions || also || summary || reading ? { work, questions, also, summary, reading } : undefined;
        brief = buildBrief(testCase.message, points, details);
      } catch (err) {
        liveErrors.push({ id: testCase.id, error: String(err) });
        return; // No AI answer: left out of the score and listed in liveErrors.
      }
    }
    elapsedMs ??= performance.now() - start;
    for (const item of brief?.items ?? []) item.group = groupOf(item);
    rows[index] = scoreCase(testCase, brief, masked.text, elapsedMs);
  }
  let next = 0;
  await Promise.all(
    Array.from({ length: opts.mode === "live" ? opts.concurrency : 1 }, async () => {
      while (next < selected.length) {
        const index = next++;
        await runCase(selected[index], index);
      }
    }),
  );
  const scored = rows.filter(Boolean);

  const summary = aggregateResults(scored);
  mkdirSync(RESULTS_DIR, { recursive: true });
  const outPath = join(RESULTS_DIR, `${[opts.mode, opts.provider].filter(Boolean).join("-")}.json`);
  writeFileSync(
    outPath,
    JSON.stringify(
      {
        mode: opts.mode,
        split: opts.split,
        timestamp: new Date().toISOString(),
        provenance: raw.provenance,
        summary,
        ...(opts.mode === "live"
          ? {
              url: opts.url,
              models: [...models],
              asked: selected.length,
              answered: scored.length,
              stoppedBeforeAi: stopped,
              aiFoundNothing: foundNothing,
              retries,
            }
          : {}),
        liveErrors,
        cases: scored,
      },
      null,
      2,
    ) + "\n",
    "utf8",
  );

  console.log(formatTable(summary));
  if (opts.mode === "live") {
    console.log(
      `Models: ${[...models].join(", ")}. Scored ${scored.length} of ${selected.length}; ${stopped.length} stopped before the AI; ${foundNothing.length} where the AI found nothing and rules answered; ${retries} retries.`,
    );
    for (const e of liveErrors) console.log(`  no answer: ${e.id}: ${e.error}`);
  }
  console.log(`\nWrote ${outPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
