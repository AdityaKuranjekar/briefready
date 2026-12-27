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

function* matches(source: string, quote: string): Generator<Span> {
  const needle = Array.from(pieces(quote), ({ value }) => value).join("").replace(/ +/g, " ").trim();
  if ((quote.normalize("NFC").match(/\p{L}/gu)?.length ?? 0) < 2 || !needle) return;

  let normalized = "";
  const starts = new Map<number, number>();
  const ends = new Map<number, number>();
  for (const { value, start, end } of pieces(source)) {
    if (value !== " " || !normalized.endsWith(" ")) {
      starts.set(normalized.length, start);
      normalized += value;
    }
    ends.set(normalized.length, end);
  }

  for (let index = normalized.indexOf(needle); index !== -1; index = normalized.indexOf(needle, index + 1)) {
    const start = starts.get(index);
    const end = ends.get(index + needle.length);
    if (start === undefined || end === undefined) continue;

    const before = source.slice(0, start);
    const after = source.slice(end);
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
