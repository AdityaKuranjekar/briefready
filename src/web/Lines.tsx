import { useEffect, useLayoutEffect, useRef, useState } from "react";

/** Thin lines from each phrase to its question, on wide screens. They are decoration: the numbers carry the meaning. */
export function Lines({ ids, tones, hot, hidden }: { ids: string[]; tones: string[]; hot: number | null; hidden: boolean }) {
  const self = useRef<SVGSVGElement>(null);
  const [paths, setPaths] = useState<{ id: string; at: number; d: string }[]>([]);
  const [, setTick] = useState(0);
  useEffect(() => {
    const again = () => setTick((value) => value + 1);
    const watch = new ResizeObserver(again);
    const page = self.current!.parentElement!;
    watch.observe(page);
    // Captured, so the long message's own scrolling moves the lines too.
    page.addEventListener("scroll", again, true);
    return () => { watch.disconnect(); page.removeEventListener("scroll", again, true); };
  }, []);
  useLayoutEffect(() => {
    const page = self.current!.parentElement!;
    const next: typeof paths = [];
    const box = page.getBoundingClientRect();
    const side = page.querySelector(".wrote")?.getBoundingClientRect();
    const message = page.querySelector("#client-message")?.getBoundingClientRect();
    if (!hidden && side && message && matchMedia("(min-width: 900px)").matches) ids.forEach((id, at) => {
      const phrase = page.querySelector(`.source [data-q~="${at}"]`);
      const end = page.querySelector(`.letter [data-line="${at}"]`);
      const from = phrase && [...phrase.getClientRects()].at(-1);
      if (!from || !end || from.bottom > message.bottom + 2 || from.bottom < message.top) return;
      const to = end.getBoundingClientRect();
      const x = from.right - box.left, y = from.bottom - box.top + 1;
      const edge = Math.max(x, side.right - box.left - 24);
      const left = to.left - box.left - 3, middle = to.top - box.top + to.height / 2;
      const bend = (left - edge) * .6;
      next.push({ id, at, d: `M${x} ${y}H${edge}C${edge + bend} ${y} ${left - bend} ${middle} ${left} ${middle}` });
    });
    if (JSON.stringify(next) !== JSON.stringify(paths)) setPaths(next);
  });
  return <svg ref={self} className="lines" aria-hidden="true">{paths.map(({ id, at, d }) =>
    <path key={id} d={d} pathLength={1} className={"t-" + tones[at] + (hot === at ? " hot" : "")} />)}</svg>;
}
