import { useRef } from "react";
import type { CSSProperties } from "react";
import { money as copy } from "../copy";
import { still } from "./motion";
import { inr, prices, TOP } from "./prices";
import { Scene } from "./Scene";
import { smooth } from "./timeline";
import { usePaint } from "./useStory";

/** One message, what five people would build from it, and what each would charge, to scale. */
export function Money({ centre }: { centre: () => [number, number] }) {
  const root = useRef<HTMLDivElement>(null);
  // Each row is drawn by the scroll position, one after another, so scrolling back takes them away again.
  usePaint((at) => {
    root.current!.querySelectorAll<HTMLElement>(".h-rows li").forEach((row, i) => {
      const grown = still() ? 1 : smooth(at, 7.45 + i * .09, 7.68 + i * .08);
      row.style.visibility = grown ? "" : "hidden";
      row.querySelector("i")!.style.transform = `scaleX(${grown})`;
      row.querySelector("b")!.style.clipPath = grown < 1 ? `inset(0 ${(1 - grown) * 100}% 0 0)` : "";
    });
  });
  return <Scene index={4} stop={8} name="money" label={copy.title} centre={centre}>
    <div ref={root} className="h-prices">
      <h2>{copy.title}</h2>
      <figure>
        <figcaption>{copy.from}</figcaption>
        <blockquote>“{copy.message}”</blockquote>
      </figure>
      <ol className="h-rows">
        {prices.map(([low, high], i) => <li key={i} style={{ "--share": high / TOP, "--from": low / high * 100 + "%", "--n": i } as CSSProperties}>
          <span>{copy.built[i]}</span>
          <span className="h-amount"><i /><b>{low === high ? inr(high) : copy.range(inr(low), inr(high))}</b></span>
        </li>)}
      </ol>
      <p className="h-so">{copy.same}</p>
      <p className="h-source">{copy.source}</p>
    </div>
  </Scene>;
}
