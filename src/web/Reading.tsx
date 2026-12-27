import { useLayoutEffect, useRef } from "react";
import type { ExtractedPoint, Item } from "../engine/types";

type Evidence = Item["evidence"][number];


export function ReadingPaper({ source, evidence }: { source: string; evidence: Evidence[] }) {
  const paper = useRef<HTMLDivElement>(null);
  const started = useRef(performance.now());
  useLayoutEffect(() => {
    const element = paper.current;
    if (!element || !evidence.length) return;
    const delay = Math.max(0, 690 - (performance.now() - started.current));
    element.style.setProperty("--unfold", delay + "ms");
    const first = element.querySelector("mark");
    if (first) element.scrollTop = first.offsetTop - 20;
  }, [evidence]);
  let cursor = 0;
  return <div className="reading-paper" aria-hidden="true">
    <div className="reading-text" ref={paper}>
    {evidence.map(({ start, end }, index) => {
      const preceding = source.slice(cursor, start);
      cursor = end;
      return <span key={start}>{preceding}<mark className="reading-word" style={{ animationDelay: `calc(var(--unfold) + ${index * 165}ms)` }}
        data-reading-quote={source.slice(start, end)}>{source.slice(start, end)}</mark></span>;
    })}
    {source.slice(cursor)}</div>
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

export type SheetFlight = { sheet: HTMLElement; from: DOMRect; scroll: number };

export function captureSheet(): SheetFlight | null {
  const sheet = document.querySelector<HTMLElement>(".reading-paper");
  if (!sheet) return null;
  return { sheet: sheet.cloneNode(true) as HTMLElement, from: sheet.getBoundingClientRect(),
    scroll: sheet.querySelector(".reading-text")?.scrollTop ?? 0 };
}

export function landSheet({ sheet, from, scroll }: SheetFlight) {
  const to = document.querySelector("#whole-message summary")?.getBoundingClientRect();
  if (!to || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  sheet.classList.add("landing");
  Object.assign(sheet.style, { left: from.x + "px", top: from.y + "px",
    width: from.width + "px", height: from.height + "px" });
  document.body.append(sheet);
  sheet.querySelector(".reading-text")!.scrollTop = scroll;
  const animation = sheet.animate([
    { transform: "none", opacity: 1 },
    { transform: `translate(${to.x - from.x}px, ${to.y - from.y}px) scale(${to.width / from.width}, ${to.height / from.height})`, opacity: 0 },
  ], { duration: 380, easing: "cubic-bezier(.22,.72,.26,1)" });
  animation.onfinish = animation.oncancel = () => sheet.remove();
}
