import { useRef } from "react";
import { still } from "./motion";
import { mix, smooth } from "./timeline";
import { usePaint } from "./useStory";

/** The last sheet's bottom edge swings round to become the line the price bars start from. */
export function Edge() {
  const line = useRef<HTMLElement>(null);
  usePaint((at, _now, stage) => {
    const u = still() ? Number(at >= 7.5) : smooth(at, 7.15, 7.85);
    const v = still() ? Number(at >= 8.5) : smooth(at, 8.15, 8.92);
    const shown = at > 7.12 && at < 8.97;
    line.current!.style.visibility = shown ? "visible" : "hidden";
    if (!shown) return;
    const root = line.current!.parentElement!;
    const sheet = root.querySelectorAll(".h-sheet")[4]!.getBoundingClientRect();
    const rows = root.querySelector(".h-rows")!.getBoundingClientRect();
    const bars = root.querySelector(".h-amount")!.getBoundingClientRect();
    const box = root.querySelector(".h-again")!.getBoundingClientRect();
    const x = mix(mix(sheet.left, bars.left - 6, u), box.left + 24, v) - stage.left;
    const y = mix(mix(sheet.bottom - 3, rows.top, u), box.bottom - 4, v) - stage.top;
    const length = mix(mix(sheet.width, rows.height, u), box.width - 48, v);
    line.current!.style.transform = `translate(${x}px,${y}px) rotate(${90 * u * (1 - v)}deg) scaleX(${length / 100})`;
  });
  return <i ref={line} className="h-edge" aria-hidden="true" />;
}
