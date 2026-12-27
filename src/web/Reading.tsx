import type { ExtractedPoint, Item } from "../engine/types";

type Evidence = Item["evidence"][number];
export type Flight = { quote: string; from: DOMRect };

export function ReadingPaper({ source, evidence }: { source: string; evidence: Evidence[] }) {
  let cursor = 0;
  return <div className="reading-paper" aria-hidden="true">
    {evidence.map(({ start, end }, index) => {
      const preceding = source.slice(cursor, start);
      cursor = end;
      return <span key={start}>{preceding}<mark className={"reading-word word-" + index}
        data-reading-quote={source.slice(start, end)}>{source.slice(start, end)}</mark></span>;
    })}
    {source.slice(cursor)}
  </div>;
}

export function readingEvidence(source: string, points: ExtractedPoint[]): Evidence[] {
  let end = 0;
  return points.flatMap(({ quote }) => {
    const start = source.indexOf(quote);
    return start < 0 ? [] : [{ quote, start, end: start + quote.length }];
  }).sort((a, b) => a.start - b.start)
    .filter((span) => {
      if (span.start < end || span.start === span.end) return false;
      end = span.end;
      return true;
    }).slice(0, 5);
}

export function captureReadingWords(): Flight[] {
  const paper = document.querySelector(".reading-paper");
  const bounds = paper?.getBoundingClientRect();
  if (!bounds) return [];
  return [...paper!.querySelectorAll<HTMLElement>("[data-reading-quote]")].flatMap((element) => {
    if (element.getClientRects().length !== 1) return [];
    const from = element.getBoundingClientRect();
    return from.top >= bounds.top && from.bottom <= bounds.bottom
      ? [{ from, quote: element.dataset.readingQuote! }] : [];
  });
}

export function flyReadingWords(flights: Flight[]) {
  if (!flights.length || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  document.querySelector(".work")?.animate([
    { transform: "translateY(6px)" },
    { transform: "translateY(0)" },
  ], { duration: 170, easing: "ease-out" });
  const quotes = [...document.querySelectorAll<HTMLElement>("[data-result-quote]")];
  for (const { quote, from } of flights) {
    let to = quotes.find((element) => element.dataset.resultQuote === quote)?.getBoundingClientRect();
    if (!to?.width || to.bottom < 0 || to.top > innerHeight) {
      to = document.querySelector("#whole-message summary")?.getBoundingClientRect();
    }
    if (!to) continue;
    const word = document.createElement("mark");
    word.className = "flying-word";
    word.ariaHidden = "true";
    word.textContent = quote;
    Object.assign(word.style, { left: from.left + "px", top: from.top + "px", width: from.width + "px", height: from.height + "px" });
    document.body.append(word);
    const animation = word.animate([
      { transform: "translate(0, 0)", opacity: 0.95 },
      { transform: "translate(" + (to.left - from.left) + "px, " + (to.top - from.top) + "px)", opacity: 0 },
    ], { duration: 280, easing: "ease-out" });
    animation.onfinish = () => word.remove();
    animation.oncancel = () => word.remove();
  }
}
