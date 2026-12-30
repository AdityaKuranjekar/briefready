import { Wordmark } from "../Wordmark";
import { useRef } from "react";
import { close as copy, hero } from "../copy";
import { COLOURS } from "./drawJobs";
import { strand, STRANDS } from "./gather";
import { still } from "./motion";
import { enter, ReadButton, type PasteProps } from "./PasteBox";
import { Scene } from "./Scene";
import { smooth } from "./timeline";
import { usePaint, useStory } from "./useStory";

export function End({ message, fileBusy, onRead, onChange, centre }: PasteProps & { centre: () => [number, number] }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const drawn = useRef("");
  const { goTo } = useStory();

  usePaint((at, _now, stage) => {
    const grown = still() ? 1 : smooth(at, 8.35, 8.98);
    const key = [grown, stage.width, stage.height].join();
    if (at <= 8.18 || drawn.current === key) return;
    drawn.current = key;
    const surface = canvas.current!, scale = Math.min(devicePixelRatio || 1, 2);
    surface.width = Math.round(stage.width * scale);
    surface.height = Math.round(stage.height * scale);
    const cx = surface.getContext("2d")!;
    cx.setTransform(scale, 0, 0, scale, 0, 0);
    const box = form.current!.getBoundingClientRect();
    cx.lineWidth = 1.5;
    cx.globalAlpha = .55;
    for (let k = 0; k < STRANDS; k++) {
      cx.strokeStyle = k % 3 === 0 ? "#2b0703" : k % 3 === 1 ? "#fff6f0" : COLOURS[1]!;
      cx.beginPath();
      strand(k, stage.width, stage.height, stage.width < 900 ? [box.left - stage.left + box.width / 2, box.bottom - stage.top - 6]
        : [box.right - stage.left - 8, box.top + box.height / 2 - stage.top], grown)
        .forEach(([x, y], i) => i ? cx.lineTo(x, y) : cx.moveTo(x, y));
      cx.stroke();
    }
  });

  return <Scene index={5} stop={9} name="end" label={copy.title} centre={centre}>
    <canvas ref={canvas} aria-hidden="true" />
    <div className="h-last">
      <h2>{copy.title}</h2>
      <p className="h-talk">{hero.talk.end}</p>
      <form ref={form} data-clarity-mask="true" className="h-again" onSubmit={onRead}>
        <textarea rows={1} value={message} readOnly={fileBusy} aria-label={hero.again} placeholder={hero.placeholder}
          onChange={(event) => onChange(event.target.value)} onKeyDown={(event) => enter(event, fileBusy)} />
        <ReadButton disabled={fileBusy} />
      </form>
    </div>
    <footer>
      <Wordmark />
      <button type="button" className="h-link" data-stop={5} onClick={() => goTo(5)}>{copy.how}</button>
      <details id="privacy">
        <summary>{copy.privacy}</summary>
        <div>{copy.privacyText.map((line) => <p key={line}>{line}</p>)}</div>
      </details>
      <button type="button" className="h-link" data-stop={0} onClick={() => goTo(0)}>{copy.top}</button>
    </footer>
  </Scene>;
}
