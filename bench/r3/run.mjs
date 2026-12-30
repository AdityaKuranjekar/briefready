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
  const opts = { mode: "rules", url: "", split: "dev", locked: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--mode") opts.mode = argv[++i] ?? "";
    else if (arg === "--url") opts.url = argv[++i] ?? "";
    else if (arg === "--split") opts.split = argv[++i] ?? "";
    else if (arg === "--locked") opts.locked = true;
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
  return opts;
}

function recordLockedRun(opts, count) {
  const entries = existsSync(LOCKED_LOG_PATH)
    ? JSON.parse(readFileSync(LOCKED_LOG_PATH, "utf8"))
    : [];
  entries.push({
    timestamp: new Date().toISOString(),
    mode: opts.mode,
    split: opts.split,
    count,
    url: opts.mode === "live" ? opts.url : null,
  });
  writeFileSync(LOCKED_LOG_PATH, JSON.stringify(entries, null, 2) + "\n", "utf8");
}

function unmaskProposal(proposal, entries, unmask) {
  if (!entries.length || !proposal) return proposal;
  return {
    ...proposal,
    points: (proposal.points ?? []).map((p) => ({
      ...p,
      title: unmask(p.title ?? "", entries),
      quote: unmask(p.quote ?? "", entries),
      settles: (p.settles ?? []).map((s) => ({ ...s, quote: unmask(s.quote ?? "", entries) })),
    })),
  };
}

async function runLiveCall(siteUrl, maskedText) {
  const base = new URL(siteUrl);
  const endpoint = new URL("/api/extract", base.origin);
  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: base.origin,
    },
    body: JSON.stringify({ text: maskedText }),
  });
  if (!response.ok) {
    const body = await response.text().catch(() => "");
    throw new Error(`HTTP ${response.status}: ${body.slice(0, 120)}`);
  }
  return response.json();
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

  if (opts.locked && (opts.split === "locked" || opts.split === "all")) {
    recordLockedRun(opts, selected.length);
  }

  if (opts.mode === "live") {
    console.log(`Live mode: making ${selected.length} calls to ${opts.url}`);
  }

  const [{ buildBrief }, { extractWithRules }, { mask, unmask }, { groupOf }] = await Promise.all([
    import("../../src/engine/buildBrief.ts"),
    import("../../src/extract/rules.ts"),
    import("../../src/privacy/mask.ts"),
    import("../../src/web/marks.ts"),
  ]);

  const rows = [];
  const liveErrors = [];
  for (const testCase of selected) {
    const start = performance.now();
    const masked = mask(testCase.message);
    let brief;
    if (opts.mode === "rules") {
      const points = extractWithRules(testCase.message);
      brief = buildBrief(testCase.message, points);
    } else {
      try {
        const proposal = await runLiveCall(opts.url, masked.text);
        const restored = unmaskProposal(proposal, masked.entries, unmask);
        brief = buildBrief(testCase.message, restored);
      } catch (err) {
        liveErrors.push({ id: testCase.id, error: String(err) });
        brief = { source: testCase.message, items: [] };
      }
    }
    const elapsedMs = performance.now() - start;
    for (const item of brief?.items ?? []) item.group = groupOf(item);
    rows.push(scoreCase(testCase, brief, masked.text, elapsedMs));
  }

  const summary = aggregateResults(rows);
  mkdirSync(RESULTS_DIR, { recursive: true });
  const outPath = join(RESULTS_DIR, `${opts.mode}.json`);
  writeFileSync(
    outPath,
    JSON.stringify(
      {
        mode: opts.mode,
        split: opts.split,
        timestamp: new Date().toISOString(),
        provenance: raw.provenance,
        summary,
        liveErrors,
        cases: rows,
      },
      null,
      2,
    ) + "\n",
    "utf8",
  );

  console.log(formatTable(summary));
  console.log(`\nWrote ${outPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
