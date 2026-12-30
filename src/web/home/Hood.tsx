import { useRef, useState } from "react";
import { hood as copy } from "../copy";
import { trades, type Trade } from "../trades";
import { Message } from "./Message";
import { pointing, still } from "./motion";
import { Scene } from "./Scene";
import { clamp, mix, sheetAt, sheetPlace, sheetsOpen } from "./timeline";
import { usePaint, useStory } from "./useStory";

function Inside({ sheet, trade }: { sheet: number; trade: Trade }) {
  const { message, words } = trades[trade];
  const said = message.slice(0, message.indexOf(" How much"));
  if (sheet === 0) return <span>“{said} {copy.phone}”</span>;
  if (sheet === 1) return <span>“{said} {copy.covered[0]}<em>{copy.covered[1]}</em>{copy.covered[2]}”</span>;
  if (sheet === 2) return <Message trade={trade} className="h-reading" />;
  if (sheet === 3) return <><span className="h-big">“{words[2].text}”</span><span><s>{copy.settled}</s></span><span>{copy.open}</span></>;
  return <>{words.map(({ client }, i) => <span key={client}>{i + 1}. {client}</span>)}</>;
}

/** Five sheets, one for each step the message goes through. Scrolling opens them and holds one up at a time. */
export function Hood({ trade, centre }: { trade: Trade; centre: () => [number, number] }) {
  const root = useRef<HTMLDivElement>(null);
  const [hot, setHot] = useState(0);
  const { goTo, wake } = useStory();
  const under = useRef(-1);
  const lift = useRef(copy.sheets.map(() => 0));
  const drag = useRef<number | null>(null);
  const dragged = useRef(false);

  /** One sheet on or back, for a swipe, a drag or an arrow key. */
  function turn(by: number) {
    const next = clamp(hot + by, 0, 4);
    goTo(5 + next / 2);
    return next;
  }

  usePaint((at, _now, stage) => {
    if (at < 4 || at > 7.9) return;
    const place = sheetPlace(at), open = still() ? 1 : sheetsOpen(at), narrow = stage.width < 900;
    const wide = Math.min(1, Math.max(.8, stage.width / 1440));
    setHot(sheetAt(at));
    let lifting = false;
    root.current!.querySelectorAll<HTMLElement>(".h-sheet").forEach((sheet, i) => {
      const away = i - place, side = clamp(away, -1, 1), on = 1 - Math.abs(side);
      const x = ((narrow ? away : i - 2) * (narrow ? 34 : 92) + side * (narrow ? 26 : 85)) * open * wide;
      const z = (90 * on - Math.abs(away) * 70 * (1 - on)) * open - i * 3 * (1 - open);
      // The sheet under a mouse tips up to 4 degrees.
      const goal = under.current === i && pointing() ? 1 : 0;
      const up = lift.current[i] = Math.abs(goal - lift.current[i]!) < .02 ? goal : mix(lift.current[i]!, goal, .2);
      lifting ||= up !== goal;
      sheet.style.zIndex = String(100 - Math.round(Math.abs(away) * 10));
      sheet.style.transform = `translateX(${x}px) translateZ(${z}px) rotateY(${(-5 * on - 36 * side) * open}deg) rotateX(${up * 4}deg)`;
    });
    return lifting;
  });

  return <Scene index={3} stop={5} name="hood" label={copy.title} centre={centre}>
    <div ref={root} className="h-inside">
      <div className="h-lead">
        <h2>{copy.title}</h2>
        <p className="h-say" aria-live="polite"><span className="sr-only">{copy.sheets[hot]![0]}. </span>{copy.sheets[hot]![1]}</p>
        <span className="h-progress" aria-hidden="true"><i style={{ transform: `scaleX(${(hot + 1) / 5})` }} /></span>
      </div>
      <div className="h-sheets" role="group" aria-label={copy.steps}
        onKeyDown={(event) => {
          const by = event.key === "ArrowRight" || event.key === "ArrowDown" ? 1 : event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : 0;
          if (!by) return;
          event.preventDefault();
          event.currentTarget.querySelectorAll<HTMLElement>(".h-sheet")[turn(by)]!.focus({ preventScroll: true });
        }}
        onPointerDown={(event) => { drag.current = event.clientX; dragged.current = false; }}
        onPointerUp={(event) => {
          const moved = drag.current === null ? 0 : event.clientX - drag.current;
          drag.current = null;
          if (Math.abs(moved) < 40) return;
          dragged.current = true;
          turn(moved < 0 ? 1 : -1);
        }}
        onPointerCancel={() => { drag.current = null; }}>
        {copy.sheets.map(([name], i) => <button type="button" key={name} className={"h-sheet" + (i === hot ? " on" : "")} data-stop={5 + i / 2}
          aria-current={i === hot ? "step" : undefined} draggable={false}
          onPointerEnter={() => { under.current = i; wake(); }} onPointerLeave={() => { under.current = -1; wake(); }}
          onClick={() => { if (!dragged.current) goTo(5 + i / 2); }}>
          <strong>{name}</strong>
          <Inside sheet={i} trade={trade} />
        </button>)}
      </div>
    </div>
  </Scene>;
}
