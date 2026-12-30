import "../runtime.mjs";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { splitCases } from "../r3/lib.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const HELDOUT_PATH = join(HERE, "heldout.json");
const R3_PATH = join(HERE, "..", "r3", "cases.json");

function itemLabel(item) {
  if (item.group) return item.group;
  return item.place === "clear" ? "confirmed" : item.evidence?.length ? "unclear" : "missing";
}

function uniqueSpans(spans) {
  const seen = new Set();
  const out = [];
  for (const s of spans) {
    const key = `${s.start}:${s.end}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(s);
  }
  return out;
}

function matchesPhrase(quote, phrase) {
  const q = quote.toLowerCase();
  const p = phrase.toLowerCase();
  return q.includes(p) || p.includes(q);
}

function evaluateDataset(cases, buildBrief, extractWithRules, groupOf, showMisses) {
  let totalExpected = 0;
  let found = 0;
  let missed = 0;
  let wronglyMarked = 0;
  let clearCases = 0;
  let clearCasesWithVague = 0;
  let badQuotes = 0;
  const misses = [];
  const falsePositives = [];

  for (const entry of cases) {
    const points = extractWithRules(entry.message);
    const brief = buildBrief(entry.message, points);
    for (const item of brief.items) item.group = groupOf(item);

    const expected = entry.expected.unclear ?? [];
    if (expected.length === 0) clearCases++;

    const nonConfirmed = brief.items.filter((item) => itemLabel(item) !== "confirmed");
    for (const phrase of expected) {
      totalExpected++;
      const covered = nonConfirmed.some((item) => {
        const spans = [...(item.vagueWords ?? []), ...(item.evidence ?? [])];
        return spans.some((s) => s.quote.includes(phrase) || phrase.includes(s.quote));
      });
      if (covered) found++;
      else {
        missed++;
        misses.push({ id: entry.id, trade: entry.trade, lang: entry.language, phrase, message: entry.message });
      }
    }

    const allVague = uniqueSpans(brief.items.flatMap((item) => item.vagueWords ?? []));
    for (const span of allVague) {
      if (entry.message.slice(span.start, span.end) !== span.quote) badQuotes++;
      const expectedMatch = expected.some((phrase) => matchesPhrase(span.quote, phrase));
      if (!expectedMatch) {
        wronglyMarked++;
        falsePositives.push({ id: entry.id, quote: span.quote, message: entry.message });
      }
    }
    if (expected.length === 0 && allVague.length > 0) {
      clearCasesWithVague++;
    }
  }

  return {
    cases: cases.length,
    totalExpected,
    found,
    missed,
    wronglyMarked,
    clearCases,
    clearCasesWithVague,
    badQuotes,
    misses: showMisses ? misses : [],
    falsePositives: showMisses ? falsePositives : [],
  };
}

function validateHeldout(data) {
  const errors = [];
  if (data.cases.length !== 60) errors.push(`expected 60 cases, got ${data.cases.length}`);
  const clearCount = data.cases.filter((c) => c.expected.unclear.length === 0).length;
  if (clearCount !== 20) errors.push(`expected 20 clear cases, got ${clearCount}`);
  for (const entry of data.cases) {
    for (const phrase of entry.expected.unclear) {
      if (!entry.message.includes(phrase)) {
        errors.push(`${entry.id}: unclear phrase not exact substring: ${JSON.stringify(phrase)}`);
      }
    }
  }
  return errors;
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const runCases = args.has("--cases") || (!args.has("--heldout"));
  const runHeldout = args.has("--heldout") || (!args.has("--cases"));
  const showDetails = args.has("--details");

  const [{ buildBrief }, { extractWithRules }, { groupOf }] = await Promise.all([
    import("../../src/engine/buildBrief.ts"),
    import("../../src/extract/rules.ts"),
    import("../../src/web/marks.ts"),
  ]);

  if (runCases) {
    const r3 = JSON.parse(readFileSync(R3_PATH, "utf8"));
    const { dev } = splitCases(r3.cases);
    const res = evaluateDataset(dev, buildBrief, extractWithRules, groupOf, showDetails);
    console.log("bench/r3/cases.json (dev, 60 cases):");
    console.log(`  found: ${res.found}/${res.totalExpected}, missed: ${res.missed}/${res.totalExpected}, wronglyMarked: ${res.wronglyMarked}, clearCasesWithVague: ${res.clearCasesWithVague}/${res.clearCases}, badQuotes: ${res.badQuotes}`);
    if (showDetails) {
      console.log("\n  Missed on cases.json (dev):");
      for (const m of res.misses) console.log(`    [${m.id} ${m.trade}/${m.lang}] ${JSON.stringify(m.phrase)} :: ${m.message}`);
      console.log("\n  Wrongly marked on cases.json (dev):");
      for (const f of res.falsePositives) console.log(`    [${f.id}] ${JSON.stringify(f.quote)} :: ${f.message}`);
    }
  }

  if (runHeldout) {
    const heldout = JSON.parse(readFileSync(HELDOUT_PATH, "utf8"));
    const errs = validateHeldout(heldout);
    if (errs.length) {
      console.error("heldout.json validation failed:\n" + errs.join("\n"));
      process.exit(1);
    }
    // Never show heldout misses during tuning; only summary numbers.
    const res = evaluateDataset(heldout.cases, buildBrief, extractWithRules, groupOf, false);
    console.log("bench/words/heldout.json (60 cases, 20 clear):");
    console.log(`  found: ${res.found}/${res.totalExpected}, missed: ${res.missed}/${res.totalExpected}, wronglyMarked: ${res.wronglyMarked}, clearCasesWithVague: ${res.clearCasesWithVague}/${res.clearCases}, badQuotes: ${res.badQuotes}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
