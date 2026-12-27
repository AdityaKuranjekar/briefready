import type { Span } from "./types";

const graphemes = new Intl.Segmenter("en", { granularity: "grapheme" });
const wordBefore = /[\p{L}\p{M}\p{N}\p{Pc}]$/u;
const wordAfter = /^[\p{L}\p{M}\p{N}\p{Pc}]/u;
const beforeApostrophe = /[\p{L}\p{M}]['’]$/u;
const afterApostrophe = /^['’][\p{L}\p{M}]/u;

function normalize(value: string) {
  return value.normalize("NFC").toLowerCase()
    .replace(/ς/g, "σ").replace(/ß/g, "ss")
    .replace(/[‘’‚‛]/g, "'").replace(/[“”„‟]/g, '"')
    .replace(/[\p{Pd}−]/gu, "-");
}

function* pieces(source: string) {
  for (const { segment, index } of graphemes.segment(source)) {
    yield { value: /^\s+$/u.test(segment) ? " " : normalize(segment), start: index, end: index + segment.length };
  }
}

interface Index { normalized: string; starts: Map<number, number>; ends: Map<number, number> }

/** Every quote is looked up in the same message, and splitting text into letters is the slow part. Keep the last few. */
const indexes = new Map<string, Index>();
function indexOf(source: string): Index {
  const known = indexes.get(source);
  if (known) return known;
  const index: Index = { normalized: "", starts: new Map(), ends: new Map() };
  for (const { value, start, end } of pieces(source)) {
    if (value !== " " || !index.normalized.endsWith(" ")) {
      index.starts.set(index.normalized.length, start);
      index.normalized += value;
    }
    index.ends.set(index.normalized.length, end);
  }
  if (indexes.size >= 8) indexes.delete(indexes.keys().next().value!);
  indexes.set(source, index);
  return index;
}

const needles = new Map<string, string>();
function needleOf(quote: string): string {
  let needle = needles.get(quote);
  if (needle === undefined) {
    needle = Array.from(pieces(quote), ({ value }) => value).join("").replace(/ +/g, " ").trim();
    if (needles.size >= 256) needles.delete(needles.keys().next().value!);
    needles.set(quote, needle);
  }
  return needle;
}

function* matches(source: string, quote: string): Generator<Span> {
  const needle = needleOf(quote);
  if ((quote.normalize("NFC").match(/\p{L}/gu)?.length ?? 0) < 2 || !needle) return;

  const { normalized, starts, ends } = indexOf(source);

  for (let index = normalized.indexOf(needle); index !== -1; index = normalized.indexOf(needle, index + 1)) {
    const start = starts.get(index);
    const end = ends.get(index + needle.length);
    if (start === undefined || end === undefined) continue;

    const before = source.slice(Math.max(0, start - 4), start);
    const after = source.slice(end, end + 4);
    const original = source.slice(start, end);
    if (wordAfter.test(original) && (wordBefore.test(before) || beforeApostrophe.test(before))) continue;
    if (wordBefore.test(original) && (wordAfter.test(after) || afterApostrophe.test(after))) continue;
    yield { start, end, quote: original };
  }
}

export function locateQuote(source: string, quote: string): Span | null {
  const first = matches(source, quote).next();
  return first.done ? null : first.value;
}

export function locateAll(source: string, quote: string): Span[] {
  return [...matches(source, quote)];
}
