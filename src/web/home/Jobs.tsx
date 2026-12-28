import { useRef, useState } from "react";
import { jobs as copy } from "../copy";
import { trades, type Trade } from "../trades";
import { ease } from "./autopilot";
import { COLOURS, drawJobs } from "./drawJobs";
import { jobsFor, UNSURE, type Picks } from "./graph";
import { Message } from "./Message";
import { pointing, still } from "./motion";
import { Scene } from "./Scene";
import { clamp, forkAt, mix, reveal, smooth } from "./timeline";
import { boxY, jobsLayout, unsureY } from "./tree";
import { usePaint, useStory } from "./useStory";

/** A question with the client's own words in that question's colour. */
function Question({ ask, phrase, colour }: { ask: string; phrase: string; colour: string }) {
  const [before, after] = ask.split("“" + phrase + "”");
  return after === undefined ? <>{ask}</> : <>{before}<span style={{ color: colour }}>“{phrase}”</span>{after}</>;
}

export function Jobs({ trade, picks, onPick, centre }: {
  trade: Trade; picks: Picks; onPick: (phrase: number, reading: number) => void; centre: () => [number, number];
}) {
  const { words } = trades[trade];
  const { count } = jobsFor(words, picks);
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const hover = useRef(-1);
  const near = useRef<{ x: number; y: number } | null>(null);
  const bend = useRef([0, 0, 0]);
  const shownCount = useRef(27);
  const change = useRef({ from: 27, before: picks, start: -1e9 });
  const [fork, setFork] = useState(-1);
  const { goTo, wake } = useStory();
  const unsure = picks.includes(UNSURE);

  function choose(phrase: number, reading: number) {
    hover.current = -1;
    change.current = { from: shownCount.current, before: picks, start: performance.now() };
    onPick(phrase, reading);
    // After the third answer there is a short pause to see it, then the reply.
    goTo(phrase + 2, 650, phrase === 2 ? 700 : 0);
  }

  usePaint((at, now, stage) => {
    const box = root.current!, surface = canvas.current!;
    const open = reveal(1, at, still());
    // The graph leaves while the words and their new lines are already on their way to the reply.
    const leave = still() ? Number(at >= 3.5) : smooth(at, 3.02, 3.6);
    const here = 1 - leave;
    box.style.visibility = here ? "" : "hidden";
    if (!open || !here) return false;
    const question = forkAt(at);
    setFork(question);
    const since = still() ? 1 : ease((now - change.current.start) / 650);
    shownCount.current = Math.round(mix(change.current.from, count, since));
    box.querySelector(".h-count b")!.textContent = String(shownCount.current);

    const tally = box.querySelector<HTMLElement>(".h-count")!;
    const asks = box.querySelector<HTMLElement>(".h-asks")!;
    const layout = jobsLayout(stage.width, stage.height,
      asks.getBoundingClientRect().bottom - stage.top + 12, tally.getBoundingClientRect().top - stage.top - 8);
    box.style.setProperty("--label", layout.boxW + "px");
    const scale = Math.min(devicePixelRatio || 1, 2);
    if (surface.width !== Math.round(stage.width * scale) || surface.height !== Math.round(stage.height * scale)) {
      surface.width = Math.round(stage.width * scale);
      surface.height = Math.round(stage.height * scale);
    }
    const cx = surface.getContext("2d")!;
    cx.setTransform(scale, 0, 0, scale, 0, 0);
    cx.clearRect(0, 0, stage.width, stage.height);

    // The branch nearest a mouse brightens and leans up to 8 px towards it.
    let leaning = false;
    const pointer = near.current;
    let closest = -1;
    if (pointer && question >= 0 && pointer.x > layout.root[0]) {
      closest = [0, 1, 2].reduce((best, i) => Math.abs(boxY(layout, i) - pointer.y) < Math.abs(boxY(layout, best) - pointer.y) ? i : best, 0);
    }
    bend.current = bend.current.map((value, i) => {
      const goal = i === closest ? clamp((pointer!.y - boxY(layout, i)) * .2, -8, 8) : 0;
      const next = Math.abs(goal - value) < .1 ? goal : mix(value, goal, .2);
      leaning ||= next !== goal;
      return next;
    });
    // Between two questions the old picture stays, and the next grows out of its chosen end.
    const step = clamp(at - 1, 0, 2), low = Math.min(2, Math.floor(step)), part = step - low;
    const picture = (phrase: number, alpha: number, grow: number) => drawJobs(cx, {
      layout, picks, before: change.current.before, since, hover: phrase === question ? (hover.current >= 0 ? hover.current : closest) : -1, bend: phrase === question ? bend.current : undefined, now, calm: still(), phrase, alpha, grow,
    });
    picture(low, 1 - smooth(part, .55, .95), (still() ? 1 : smooth(at, .3, .95)) * here);
    const size = low < 2 ? smooth(part, .02, .9) : 0;
    if (size) {
      const pick = picks[low], end = [layout.boxX + layout.boxW, boxY(layout, pick != null && pick >= 0 ? pick : 1)];
      cx.save();
      cx.translate(mix(end[0]!, layout.root[0], size) - layout.root[0] * size, mix(end[1]!, layout.root[1], size) - layout.root[1] * size);
      cx.scale(size, size);
      picture(low + 1, Math.min(1, size * 3), 1);
      cx.restore();
    }

    asks.style.transform = leave ? `translateX(${-leave * stage.width}px)` : "";
    tally.style.transform = leave ? `translateY(${leave * stage.height * .5}px)` : "";

    // The message arrives from the card it was on.
    const message = box.querySelector<HTMLElement>(".h-top")!;
    const card = document.querySelector("#h-card p")!.getBoundingClientRect();
    message.style.transform = "none";
    const home = message.getBoundingClientRect();
    const away = still() ? 0 : 1 - smooth(at, .35, .95);
    if (away > 0) {
      message.style.transform = `translate(${mix(0, card.left - home.left, away)}px,${mix(0, card.top - home.top, away)}px) scale(${mix(1, card.width / home.width, away)})`;
    }

    box.querySelectorAll<HTMLElement>(".h-fork").forEach((group, index) => {
      const gap = at - (index + 1);
      // Between two questions only the words and colours cross over.
      const shown = gap < 0 ? smooth(gap, -.55, -.03) : 1 - smooth(gap, .03, .45);
      const title = asks.children[index] as HTMLElement;
      title.classList.toggle("away", !shown);
      title.style.opacity = shown < 1 && shown ? String(shown) : "";
      title.style.transform = shown < 1 ? `translateY(${gap * -22}px)` : "";
      group.classList.toggle("away", !shown);
      group.querySelectorAll<HTMLElement>(".h-pick").forEach((button, choice) => {
        const y = choice < 3 ? boxY(layout, choice) : unsureY(layout);
        button.style.opacity = shown < 1 && shown ? String(shown) : "";
        // On the way out each choice folds back into the start of the graph.
        const x = mix(layout.boxX, layout.root[0], leave);
        button.style.transform = `translate(${x}px,${mix(y, layout.root[1], leave)}px) translateY(-50%) scale(${1 - leave})`;
      });
    });
    return leaning || since < 1 || (!still() && open > .5);
  });

  return <Scene index={1} stop={1} name="jobs" label={copy.label} centre={centre}>
    <div ref={root} className="h-tree"
      onPointerMove={(event) => {
        if (!pointing()) return;
        const box = event.currentTarget.getBoundingClientRect();
        near.current = { x: event.clientX - box.left, y: event.clientY - box.top };
        wake();
      }}
      onPointerLeave={() => { near.current = null; wake(); }}>
      <canvas ref={canvas} aria-hidden="true" />
      <div className="h-side">
        <Message trade={trade} className="h-quote h-top" active={fork} />
        <div className="h-asks">
          {words.map(({ text, ask }, phrase) => <div key={trade + text} className="h-ask away">
            <p className="h-step">{copy.step(phrase + 1)}</p>
            <h2><Question ask={ask} phrase={text} colour={COLOURS[phrase]!} /></h2>
            <p className="h-help">{copy.help}</p>
          </div>)}
        </div>
        <div className="h-count">
          <b aria-hidden="true" />
          <p role="status">{unsure ? copy.asked : count === 1 ? copy.one : copy.could(count)}</p>
          <button type="button" className={"h-link" + (fork > 0 ? "" : " away")} data-stop={Math.max(1, fork + 1)}
            onClick={() => goTo(Math.max(1, fork))}>{copy.back}</button>
        </div>
      </div>
      {words.map(({ text, readings, ask }, phrase) => <div key={trade + text} className={"h-fork away c" + phrase} data-stop={phrase + 1}
        role="group" aria-label={ask}>
        {[...readings, copy.unsure].map((reading, index) => {
          const value = index < 3 ? index : UNSURE;
          const light = () => { hover.current = value; wake(); };
          const dim = () => { hover.current = -1; wake(); };
          return <button type="button" key={reading} className={"h-pick" + (value === UNSURE ? " un" : "")} aria-pressed={picks[phrase] === value}
            onClick={() => choose(phrase, value)} onPointerEnter={light} onPointerLeave={dim} onFocus={light} onBlur={dim}>{reading}</button>;
        })}
      </div>)}
    </div>
  </Scene>;
}
