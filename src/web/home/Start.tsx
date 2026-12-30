import { useRef, useState } from "react";
import { Button } from "../Buttons";
import { hero as copy } from "../copy";
import { trades, type Trade } from "../trades";
import { COLOURS } from "./drawJobs";
import { Message } from "./Message";
import { still } from "./motion";
import { Hidden } from "../hidden/Hidden";
import { loadExtra, saveExtra } from "../hidden/store";
import { PasteBox, type PasteProps } from "./PasteBox";
import { Scene } from "./Scene";
import { smooth } from "./timeline";
import { curve, type Point } from "./tree";
import { usePaint } from "./useStory";

/** Three fine branches grow out of the message, so the graph has begun before anyone scrolls. */
export function Start({ trade, own, dropping, onTrade, ...paste }: PasteProps & { trade: Trade; own: boolean; dropping: boolean; onTrade: (trade: Trade) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const born = useRef(0);
  const [extra, setExtra] = useState(loadExtra);
  usePaint((at, now, stage) => {
    if (at >= 1) return;
    born.current ||= now;
    const grown = still() ? 1 : smooth(now - born.current, 150, 850);
    const surface = canvas.current!, scale = Math.min(devicePixelRatio || 1, 2);
    surface.width = Math.round(stage.width * scale);
    surface.height = Math.round(stage.height * scale);
    const cx = surface.getContext("2d")!;
    cx.setTransform(scale, 0, 0, scale, 0, 0);
    const box = document.querySelector(".h-start .paste")!.getBoundingClientRect();
    const narrow = stage.width < 900;
    const low = document.getElementById("h-card")!.getBoundingClientRect().bottom - stage.top;
    // A phone has no room beside the box, so the branches sit under the example, when there is room there.
    if (narrow && stage.height - low < 120) return grown < 1;
    const root: Point = narrow ? [24, (low + stage.height) / 2 + 10] : [box.right - stage.left + 4, box.top + box.height / 2 - stage.top];
    cx.lineWidth = 1.6;
    cx.lineCap = "round";
    COLOURS.forEach((colour, i) => {
      const end: Point = narrow
        ? [stage.width * .82, root[1] + (i - 1) * Math.min(56, (stage.height - low) * .28)]
        : [stage.width * .9, stage.height * (.2 + i * .28)];
      const points = [...curve(root, [end[0] - (narrow ? 30 : 60), end[1]], 40), end];
      cx.strokeStyle = cx.fillStyle = "#2b0703";
      cx.beginPath();
      points.slice(0, Math.ceil((points.length - 1) * grown) + 1).forEach(([x, y], n) => n ? cx.lineTo(x, y) : cx.moveTo(x, y));
      cx.stroke();
      // The dot rides the tip, so a line never ends in nothing while it grows.
      const [tipX, tipY] = points[Math.ceil((points.length - 1) * grown)]!;
      cx.fillStyle = colour;
      cx.beginPath();
      cx.arc(tipX, tipY, 6, 0, 7);
      cx.fill();
      if (grown < 1) return;
      for (const spread of [-9, 0, 9]) {
        cx.beginPath();
        cx.moveTo(end[0], end[1]);
        cx.lineTo(end[0] + 18, end[1] + spread);
        cx.stroke();
      }
      // Drawn again, over the roots of the three fine branches.
      cx.beginPath();
      cx.arc(end[0], end[1], 6, 0, 7);
      cx.fill();
    });
    return grown < 1;
  });

  return <Scene index={0} stop={0} name="start" label={copy.title}
    links={<nav aria-label="Page"><a className="h-link" href="#trust">Accuracy</a><button type="button" className="h-link" onClick={paste.onSettings}>Settings</button></nav>}>
    <canvas ref={canvas} aria-hidden="true" />
    <div className="h-first-page">
      <h1>{copy.title}</h1>
      <p className="h-get">{copy.get}</p>
      <PasteBox {...paste} dropping={dropping} />
      {own && <Hidden message={paste.message} extra={extra} onExtra={(words) => { saveExtra(words); setExtra(words); }} />}
      {/* Hidden once the box holds their own message, so an example can never replace it. */}
      {!own && <div className="h-chips" role="group" aria-label={copy.examples}>
        <span aria-hidden="true">{copy.tryOne}</span>
        {(Object.keys(trades) as Trade[]).map((name) => <Button key={name} className="h-chip" disabled={paste.fileBusy}
          aria-pressed={paste.message === trades[name].message}
          onClick={() => { onTrade(name); paste.onExample(trades[name].message); }}>{name}</Button>)}
      </div>}
      <div className="h-card" id="h-card">
        <span className="h-from">{copy.from}</span>
        <Message key={trade} trade={trade} className="h-quote lights" />
      </div>
    </div>
  </Scene>;
}
