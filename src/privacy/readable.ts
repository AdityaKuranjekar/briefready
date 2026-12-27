import type { Span } from "../engine/types";

const invisible = /[\p{Default_Ignorable_Code_Point}\p{Cf}\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/gu;

export function visibleText(source: string): string {
  return source.replace(invisible, "");
}

export function readableSource(source: string) {
  const offsets: number[] = [];
  let text = "";
  let end = 0;
  for (const match of source.matchAll(invisible)) {
    text += source.slice(end, match.index);
    for (; end < match.index; end++) offsets.push(end);
    end += match[0].length;
  }
  text += source.slice(end);
  for (; end < source.length; end++) offsets.push(end);
  return {
    text,
    original(span: Span): Span {
      const start = offsets[span.start] ?? source.length;
      const end = (offsets[span.end - 1] ?? start - 1) + 1;
      return { start, end, quote: source.slice(start, end) };
    },
  };
}
