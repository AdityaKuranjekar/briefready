import type { Span } from "../engine/types";

export const spanAt = (source: string, start: number, end: number): Span => ({ start, end, quote: source.slice(start, end) });

/** The pieces between separators, with their offsets. Separators stay out of the pieces. */
export function split(source: string, separator: RegExp): Span[] {
  const pieces: Span[] = [];
  let from = 0;
  const add = (to: number) => { if (source.slice(from, to).trim()) pieces.push(spanAt(source, from, to)); };
  for (const match of source.matchAll(separator)) {
    add(match.index);
    from = match.index + match[0].length;
  }
  add(source.length);
  return pieces;
}

/** First match of a global pattern that is not switched off by the words just before or after it. */
export function firstPlain(source: string, pattern: RegExp, before?: RegExp, after?: RegExp): Span | undefined {
  for (const match of source.matchAll(pattern)) {
    const end = match.index + match[0].length;
    if (before?.test(source.slice(Math.max(0, match.index - 30), match.index))) continue;
    if (after?.test(source.slice(end, end + 30))) continue;
    return spanAt(source, match.index, end);
  }
  return undefined;
}
