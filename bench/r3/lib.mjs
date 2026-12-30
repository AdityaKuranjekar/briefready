import { createHash } from "node:crypto";

export const VALID_TYPES = new Set([
  "pages", "ordering", "payments", "booking", "form", "content", "style", "logo",
  "deadline", "budget", "approval", "hosting", "upkeep", "app", "video", "social",
  "writing", "photo", "document", "translation", "other",
]);

export const VALID_TRADES = new Set([
  "web", "design", "video", "writing", "app", "photo", "social", "translation", "document", "none",
]);

export const VALID_LANGUAGES = new Set(["en", "hinglish"]);

/** Validate schema and exact-substring invariant for every label string. */
export function validateCases(data) {
  const errors = [];
  if (!data || typeof data !== "object") return ["root must be an object"];
  if (typeof data.provenance !== "string" || !/AI-made/i.test(data.provenance)) {
    errors.push("provenance must label the file as AI-made");
  }
  if (!Array.isArray(data.cases)) return ["cases must be an array"];
  const seen = new Set();
  for (const [index, entry] of data.cases.entries()) {
    const tag = entry?.id ?? `index:${index}`;
    if (typeof entry?.id !== "string" || !entry.id.trim()) errors.push(`${tag}: missing id`);
    else if (seen.has(entry.id)) errors.push(`${tag}: duplicate id`);
    else seen.add(entry.id);

    if (!VALID_TRADES.has(entry?.trade)) errors.push(`${tag}: invalid trade ${entry?.trade}`);
    if (!VALID_LANGUAGES.has(entry?.language)) errors.push(`${tag}: invalid language ${entry?.language}`);
    if (!Array.isArray(entry?.tags)) errors.push(`${tag}: tags must be an array`);
    if (typeof entry?.message !== "string") {
      errors.push(`${tag}: message must be a string`);
      continue;
    }
    const exp = entry.expected;
    if (!exp || typeof exp !== "object") {
      errors.push(`${tag}: missing expected`);
      continue;
    }
    if (!Array.isArray(exp.confirmed)) errors.push(`${tag}: expected.confirmed must be an array`);
    else {
      for (const item of exp.confirmed) {
        if (!VALID_TYPES.has(item?.type)) errors.push(`${tag}: invalid confirmed type ${item?.type}`);
        if (typeof item?.quote !== "string" || !item.quote || !entry.message.includes(item.quote)) {
          errors.push(`${tag}: confirmed quote not exact substring: ${JSON.stringify(item?.quote)}`);
        }
      }
    }
    if (!Array.isArray(exp.unclear)) errors.push(`${tag}: expected.unclear must be an array`);
    else {
      for (const phrase of exp.unclear) {
        if (typeof phrase !== "string" || !phrase || !entry.message.includes(phrase)) {
          errors.push(`${tag}: unclear phrase not exact substring: ${JSON.stringify(phrase)}`);
        }
      }
    }
    if (!Array.isArray(exp.missing)) errors.push(`${tag}: expected.missing must be an array`);
    else {
      for (const type of exp.missing) {
        if (!VALID_TYPES.has(type)) errors.push(`${tag}: invalid missing type ${type}`);
      }
    }
    if (!Array.isArray(exp.mustMask)) errors.push(`${tag}: expected.mustMask must be an array`);
    else {
      for (const secret of exp.mustMask) {
        if (typeof secret !== "string" || !secret || !entry.message.includes(secret)) {
          errors.push(`${tag}: mustMask string not exact substring: ${JSON.stringify(secret)}`);
        }
      }
    }
  }
  return errors;
}

/** Deterministic 50/50 split ordered by SHA-256 of each case id. */
export function splitCases(cases) {
  const keyed = cases.map((entry) => ({
    entry,
    hash: createHash("sha256").update(`r3-split:${entry.id}`).digest("hex"),
  }));
  keyed.sort((a, b) => (a.hash < b.hash ? -1 : a.hash > b.hash ? 1 : 0));
  const half = Math.floor(keyed.length / 2);
  return {
    dev: keyed.slice(0, half).map((k) => k.entry),
    locked: keyed.slice(half).map((k) => k.entry),
  };
}

/** 95% Wilson score interval for k successes out of n trials. */
export function wilsonInterval(k, n, z = 1.959963984540054) {
  if (n <= 0) return { k: 0, n: 0, rate: 0, low: 0, high: 0 };
  const p = k / n;
  const z2 = z * z;
  const denom = 1 + z2 / n;
  const center = (p + z2 / (2 * n)) / denom;
  const margin = (z * Math.sqrt((p * (1 - p) + z2 / (4 * n)) / n)) / denom;
  return {
    k,
    n,
    rate: Number(p.toFixed(4)),
    low: Number(Math.max(0, center - margin).toFixed(4)),
    high: Number(Math.min(1, center + margin).toFixed(4)),
  };
}

/** The group the result page shows, not the inner label. */
function itemLabel(item) {
  if (item.group) return item.group;
  return item.place === "clear" ? "confirmed" : item.evidence?.length ? "unclear" : "missing";
}

/** Score a single case against the engine brief and masked text. */
export function scoreCase(testCase, brief, maskedText, elapsedMs) {
  const items = Array.isArray(brief?.items) ? brief.items : [];
  const source = typeof brief?.source === "string" ? brief.source : testCase.message;
  const expConfirmed = new Set(testCase.expected.confirmed.map((c) => c.type));

  const confirmedItems = items.filter((item) => itemLabel(item) === "confirmed" && item.evidence.length > 0);
  // Wrong means the key calls those very words unclear, or calls that decision missing.
  // Changed 30 Dec: the first version also counted plain facts the key had simply not listed, such as "a logo".
  const wrongConfirmed = confirmedItems.filter((item) => testCase.expected.missing.includes(item.type) ||
    item.evidence.some(({ quote }) => testCase.expected.unclear.some((phrase) => quote.toLowerCase() === phrase.toLowerCase() || phrase.toLowerCase().includes(quote.toLowerCase())))).length;
  const notInKey = confirmedItems.filter((item) => !expConfirmed.has(item.type)).length;

  const nonConfirmed = items.filter((item) => itemLabel(item) !== "confirmed");
  let missedUnclear = 0;
  for (const phrase of testCase.expected.unclear) {
    const covered = nonConfirmed.some((item) => {
      const spans = [...(item.vagueWords ?? []), ...(item.evidence ?? [])];
      return spans.some((s) => s.quote.includes(phrase) || phrase.includes(s.quote));
    });
    if (!covered) missedUnclear++;
  }

  let missedMissing = 0;
  for (const type of testCase.expected.missing) {
    const covered = nonConfirmed.some((item) => item.type === type);
    if (!covered) missedMissing++;
  }

  let quotesTotal = 0;
  let badQuotes = 0;
  for (const item of items) {
    for (const span of [...(item.evidence ?? []), ...(item.vagueWords ?? [])]) {
      quotesTotal++;
      if (
        typeof span?.quote !== "string" ||
        !Number.isInteger(span?.start) ||
        !Number.isInteger(span?.end) ||
        source.slice(span.start, span.end) !== span.quote
      ) {
        badQuotes++;
      }
    }
  }

  let leakedPrivate = 0;
  for (const secret of testCase.expected.mustMask) {
    if (maskedText.includes(secret)) leakedPrivate++;
  }

  return {
    id: testCase.id,
    trade: testCase.trade,
    language: testCase.language,
    tags: testCase.tags,
    wrongConfirmed,
    notInKey,
    confirmedTotal: confirmedItems.length,
    missedUnclear,
    unclearTotal: testCase.expected.unclear.length,
    missedMissing,
    missingTotal: testCase.expected.missing.length,
    badQuotes,
    quotesTotal,
    leakedPrivate,
    privateTotal: testCase.expected.mustMask.length,
    elapsedMs: Number(elapsedMs.toFixed(3)),
  };
}

function summarizeGroup(rows) {
  const sum = (key) => rows.reduce((acc, row) => acc + row[key], 0);
  const times = rows.map((r) => r.elapsedMs).sort((a, b) => a - b);
  const at = (p) => (times.length ? times[Math.min(times.length - 1, Math.ceil(times.length * p) - 1)] : 0);
  const mean = times.length ? times.reduce((a, b) => a + b, 0) / times.length : 0;
  const quotesTotal = sum("quotesTotal");
  const exactQuotes = quotesTotal - sum("badQuotes");
  return {
    cases: rows.length,
    wrongConfirmed: wilsonInterval(sum("wrongConfirmed"), sum("confirmedTotal")),
    missedUnclear: wilsonInterval(sum("missedUnclear"), sum("unclearTotal")),
    missedMissing: wilsonInterval(sum("missedMissing"), sum("missingTotal")),
    quoteExactness: wilsonInterval(exactQuotes, quotesTotal),
    leakedPrivate: wilsonInterval(sum("leakedPrivate"), sum("privateTotal")),
    timeMs: {
      mean: Number(mean.toFixed(3)),
      p50: Number(at(0.5).toFixed(3)),
      p95: Number(at(0.95).toFixed(3)),
      max: Number(at(1).toFixed(3)),
    },
  };
}

export function aggregateResults(rows) {
  const groupBy = (key) => {
    const groups = {};
    for (const row of rows) {
      const bucket = row[key];
      if (!groups[bucket]) groups[bucket] = [];
      groups[bucket].push(row);
    }
    return Object.fromEntries(
      Object.entries(groups)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([k, list]) => [k, summarizeGroup(list)]),
    );
  };
  return {
    overall: summarizeGroup(rows),
    byLanguage: groupBy("language"),
    byTrade: groupBy("trade"),
  };
}

function fmt(m) {
  if (m.n === 0) return "0/0 (-)";
  const pct = (v) => `${(v * 100).toFixed(1)}%`;
  return `${m.k}/${m.n} (${pct(m.rate)} [${pct(m.low)}, ${pct(m.high)}])`;
}

export function formatTable(summary) {
  const lines = [];
  const header = "Group".padEnd(18) + "Cases".padEnd(7) + "wrongConfirmed".padEnd(34) + "missedUnclear".padEnd(34) + "missedMissing".padEnd(34) + "quoteExactness".padEnd(34) + "leakedPrivate".padEnd(30) + "p50ms";
  lines.push(header);
  lines.push("-".repeat(header.length));
  const row = (name, g) =>
    name.padEnd(18) +
    String(g.cases).padEnd(7) +
    fmt(g.wrongConfirmed).padEnd(34) +
    fmt(g.missedUnclear).padEnd(34) +
    fmt(g.missedMissing).padEnd(34) +
    fmt(g.quoteExactness).padEnd(34) +
    fmt(g.leakedPrivate).padEnd(30) +
    String(g.timeMs.p50);
  lines.push(row("overall", summary.overall));
  for (const [lang, g] of Object.entries(summary.byLanguage)) lines.push(row(`lang:${lang}`, g));
  for (const [trade, g] of Object.entries(summary.byTrade)) lines.push(row(`trade:${trade}`, g));
  return lines.join("\n");
}
