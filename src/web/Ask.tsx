import { useEffect, useRef, useState } from "react";
import type { CSSProperties, FormEvent, KeyboardEvent } from "react";
import { choicesFor, titleFor } from "../assist/choices";
import type { Brief, Question } from "../engine/types";
import { displayLabel } from "../reply";
import { Button } from "./Buttons";
import { ask as copy, hero, know, point, result } from "./copy";
import { ease } from "./home/autopilot";
import { COLOURS } from "./home/drawJobs";
import { still } from "./home/motion";
import { pen } from "./home/pen";
import { curve, type Point } from "./home/tree";
import { marksFor, phraseFor, toneOf } from "./marks";
import { NO_GUESS, choiceFor, dayWords, meaningsLeft, tasteFor, type Action, type State } from "./state";
import "./home/world.css";
import "./home/home.css";
import "./home/scenes.css";
import "./ask.css";

const choicesOf = (brief: Brief, question: Question) => choicesFor(question.id, tasteFor(brief, question)?.options);
const lineOf = (question: Question) => ({ id: question.id, text: question.ask, question });
/** Their words without the last full stop, cut at a word when they run long. */
const short = (words: string) => {
  const clean = words.trim().replace(/[.,;:]+$/u, "");
  return clean.length <= 60 ? clean : clean.slice(0, 60).replace(/\s+\S*$/u, "") + "…";
};

/** Colour is status, as in the brief: mint confirmed, amber unclear, pink missing. */
const TONE = { confirmed: ["c0", COLOURS[0]!], unclear: ["c1", COLOURS[1]!], missing: ["c2", COLOURS[2]!], none: ["cn", "#fff6f0"] } as const;

/** Their message, with the words behind each question underlined in that question's status colour. */
function Said({ brief, asks, at }: { brief: Brief; asks: Question[]; at: number }) {
  let done = 0;
  const parts = marksFor(brief, asks.map(lineOf)).filter(({ kind }) => kind === "asked").map((mark) => {
    const lead = brief.source.slice(done, mark.start);
    done = mark.end;
    const on = mark.questions.includes(at);
    const tone = TONE[toneOf(brief, lineOf(asks[on ? at : mark.questions[0]!]!))][0];
    return <span key={mark.start}>{lead}<b className={"h-phrase " + tone + (on ? " on" : "")}>
      {brief.source.slice(mark.start, mark.end)}</b></span>;
  });
  return <div className="ask-said" role="region" aria-label={result.message} tabIndex={brief.source.length > 160 ? 0 : undefined}>
    <p dir="auto">{parts}{brief.source.slice(done)}</p>
  </div>;
}

interface Branch { x: number; y: number; right: number; lit: number; chosen: boolean; dashed: boolean }
/** How many ways one of the next questions could go. A guess only hints that more may follow. */
interface Level { ways: number; real: boolean }
interface Picture { root: Point; branches: Branch[]; colour: string; cream: string; levels: [Level, Level]; end: number }

function paint(cx: CanvasRenderingContext2D, { root, branches, colour, cream, levels: [near, far], end }: Picture, strength: number, grow: number) {
  const { line, dot } = pen(cx, colour, strength);
  const reveal = (from: number, to: number) => Math.max(0, Math.min(1, (grow - from) / (to - from)));
  /** A real way is a full line. A hint fades along its length and has no end, because we do not know it. */
  const way = (from: Point, to: Point, level: Level, alpha: [number, number], grown: number) => {
    const points = curve(from, to, 10);
    if (level.real) return line(points, alpha[0], grown);
    for (let i = 0; i < 10 * grown; i++) line(points.slice(i, i + 2), alpha[0] + (alpha[1] - alpha[0]) * i / 10, 1);
  };
  const solid = branches.filter(({ dashed }) => !dashed);
  const room = Math.min(210, (solid[0]?.y ?? 105) * 2 - 12, ...solid.slice(1).map(({ y }, i) => y - solid[i]!.y));
  for (const { x, y, right, lit, dashed } of branches) {
    cx.setLineDash(dashed ? [3, 7] : []);
    line(curve(root, [x, y], 24), lit, reveal(0, .6), dashed ? cream : colour);
    cx.setLineDash([]);
    if (dashed) continue;
    const ends = near.ways * far.ways, gap = room / ends, at = (i: number) => y + (i - (ends - 1) / 2) * gap;
    const middle = right + (end - right) * .5;
    for (let i = 0; i < near.ways; i++) {
      const mid: Point = [middle, at(i * far.ways + (far.ways - 1) / 2)];
      way([right, y], mid, near, near.real ? [lit, lit] : [lit * .8, lit * .5], reveal(.35, .75));
      if (near.real && !far.real && grow >= 1) dot(mid, 2.4, lit);
      for (let j = 0; j < far.ways; j++) {
        const tip: Point = [end, at(i * far.ways + j)];
        way(mid, tip, far, near.real && far.real ? [lit, lit] : [lit * .5, 0], reveal(.65, 1));
        if (near.real && far.real && grow >= 1) dot(tip, 2.4, lit);
      }
    }
  }
  cx.globalAlpha = 1;
}

/** The branches behind the pills. One loop, which runs while something grows and then sleeps. */
function useGraph(key: string, colour: string, levels: [Level, Level]) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const hover = useRef(-1);
  const last = useRef<Picture | null>(null);
  const change = useRef<{ key: string; start: number; from: Point | null; old: Picture | null }>({ key: "", start: 0, from: null, old: null });
  const frame = useRef(0);
  const redraw = useRef(() => {});

  redraw.current = () => {
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame((now) => {
      const host = box.current, surface = canvas.current;
      // A phone shows a plain line beside the pills instead, so there is nothing to draw.
      if (!host || !surface || !surface.offsetParent) return;
      const area = surface.getBoundingClientRect();
      const scale = Math.min(devicePixelRatio || 1, 2);
      if (surface.width !== Math.round(area.width * scale) || surface.height !== Math.round(area.height * scale)) {
        surface.width = Math.round(area.width * scale);
        surface.height = Math.round(area.height * scale);
      }
      const any = host.querySelector("[data-chosen]");
      const branches = [...host.querySelectorAll<HTMLElement>("[data-branch]")].map((node, index): Branch => {
        const at = node.getBoundingClientRect();
        const chosen = node.hasAttribute("data-chosen");
        return { x: at.left - area.left, y: at.top + at.height / 2 - area.top, right: at.right - area.left,
          lit: chosen ? 1 : hover.current === index ? .9 : any ? .15 : .55, chosen, dashed: node.matches(".un") };
      });
      const start = host.querySelector("[data-root]")!.getBoundingClientRect();
      const root: Point = [start.left + start.width / 2 - area.left, start.top + start.height / 2 - area.top];
      const picture: Picture = { root, branches, colour, levels, end: area.width - 6,
        cream: getComputedStyle(host).getPropertyValue("--w-cream").trim() };
      const since = still() ? 1 : Math.min(1, (now - change.current.start) / 300);
      const grown = ease(since);
      const cx = surface.getContext("2d")!;
      cx.setTransform(scale, 0, 0, scale, 0, 0);
      cx.clearRect(0, 0, area.width, area.height);
      cx.lineCap = cx.lineJoin = "round";
      const { from, old } = change.current;
      if (old && since < 1) paint(cx, old, 1 - grown, 1);
      cx.save();
      // The next question grows out of the end of the choice just made.
      if (from && since < 1) {
        const size = .25 + .75 * grown;
        cx.translate(from[0] + (picture.root[0] - from[0]) * grown, from[1] + (picture.root[1] - from[1]) * grown);
        cx.scale(size, size);
        cx.translate(-picture.root[0], -picture.root[1]);
      }
      paint(cx, picture, 1, grown);
      cx.restore();
      last.current = picture;
      if (since < 1) redraw.current();
    });
  };

  useEffect(() => {
    if (change.current.key !== key) {
      const old = last.current;
      const chosen = old?.branches.find((branch) => branch.chosen);
      change.current = { key, start: performance.now(), from: chosen ? [chosen.right, chosen.y] : null, old };
      hover.current = -1;
    }
    redraw.current();
  });
  useEffect(() => {
    const watch = new ResizeObserver(() => redraw.current());
    watch.observe(box.current!);
    void document.fonts.ready.then(() => redraw.current());
    return () => { watch.disconnect(); cancelAnimationFrame(frame.current); };
  }, []);

  return { box, canvas, light: (index: number) => { hover.current = index; redraw.current(); } };
}

export function Ask({ state, brief, asks, at, dispatch, onStep, onNew }: {
  state: State; brief: Brief; asks: Question[]; at: number; dispatch: (action: Action) => void;
  onStep: (step: number | undefined, brief?: boolean) => void; onNew: () => void;
}) {
  const question = asks[at]!;
  const { edits } = state.draft;
  const picked = choiceFor(edits, question.id);
  const choices = choicesOf(brief, question);
  const { date } = choices;
  // A date or an amount cannot be guessed, so only what they really said can be entered.
  const told = NO_GUESS.has(question.id);
  const options = told ? [] : choices.options;
  const title = titleFor(question.id, question.question, tasteFor(brief, question)?.options);
  const phrase = phraseFor(brief, lineOf(question))?.quote;
  const next = at + 1 < asks.length ? at + 1 : undefined;
  const level = (each?: Question): Level => {
    const ways = each && !NO_GUESS.has(each.id) ? choicesOf(brief, each).options.length : 0;
    return ways > 1 ? { ways, real: true } : { ways: 3, real: false };
  };
  const status = toneOf(brief, lineOf(question));
  const [tone, colour] = TONE[status];
  const graph = useGraph(question.id, colour, [level(asks[at + 1]), level(asks[at + 2])]);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [day, setDay] = useState("");
  useEffect(() => {
    setDay("");
    return () => clearTimeout(timer.current);
  }, [question.id]);

  const understood = [...new Set(brief.items
    .filter((item) => item.origin === "client" && (item.place !== "waiting" || displayLabel(item) === "confirmed"))
    .flatMap((item) => item.evidence.slice(0, 1).map(({ quote }) => short(quote))))];
  const meanings = meaningsLeft(brief, edits);
  const typed = typeof picked === "string" && !options.some(({ value }) => value === picked) ? picked : "";

  /** A pick goes in as the freelancer's own suggestion. "Not sure" leaves the question for the client. */
  function choose(value: string | null) {
    clearTimeout(timer.current);
    if (value !== picked) dispatch({ type: "answer", id: question.id, value, ...(value !== null && !told && { mine: true }) });
    // A short pause shows the branch that was chosen.
    timer.current = setTimeout(() => onStep(next), still() ? 0 : 220);
  }
  function write(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const words = String(new FormData(event.currentTarget).get("words") ?? "").trim();
    if (words) choose(words);
  }
  function pickDate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (day) choose(copy.by(dayWords(day)));
  }
  function arrows(event: KeyboardEvent<HTMLElement>) {
    const move = event.key === "ArrowDown" || event.key === "ArrowRight" ? 1 : event.key === "ArrowUp" || event.key === "ArrowLeft" ? -1 : 0;
    const target = event.target as HTMLElement;
    if (!move || !target.matches(".h-pick, #work-title")) return;
    const pills = [...event.currentTarget.querySelectorAll<HTMLElement>(".h-pick")];
    const from = pills.indexOf(target);
    event.preventDefault();
    pills[from < 0 ? 0 : (from + move + pills.length) % pills.length]?.focus();
  }
  const lights = (index: number) => ({ onPointerEnter: () => graph.light(index), onPointerLeave: () => graph.light(-1),
    onFocus: () => graph.light(index), onBlur: () => graph.light(-1) });
  const field = !options.length && !date;
  const fields = (date ? 1 : 0) + (field ? 1 : 0);

  return <main className="ask night" onKeyDown={arrows}>
    <header className="ask-bar">
      <span className="wordmark">{hero.brand}</span>
      <Button className="see-brief" onClick={() => onStep(undefined, true)}>{copy.skip}</Button>
    </header>
    <div className="ask-words">
      <Said brief={brief} asks={asks} at={at} />
      <div key={question.id} className="ask-title">
        <p>{copy.step(at + 1, asks.length)}{status !== "none" && <> · <b className={"status " + tone}>{point.states[status]}</b></>}</p>
        {!phrase && <p>{copy.silent}</p>}
        <h1 id="work-title" tabIndex={-1}>
          {phrase && <span>{copy.wrote} <q className={tone}>{short(phrase)}</q>.</span>} <span>{title}</span>
        </h1>
        <p>{told ? copy.told : options.length ? copy.choose : copy.write}</p>
        <p>{copy.optional}</p>
      </div>
    </div>
    <div ref={graph.box} className={"ask-graph " + tone}>
      <canvas ref={graph.canvas} aria-hidden="true" />
      <i className="ask-root" data-root aria-hidden="true" />
      <ul key={question.id} role="group" aria-label={title} style={{ "--rows": options.length + fields + 1 } as CSSProperties}>
        {options.map(({ label, value }, index) => <li key={value}>
          <button type="button" className="h-pick" data-branch data-chosen={picked === value || undefined} aria-pressed={picked === value}
            onClick={() => choose(value)} {...lights(index)}>{label}</button>
        </li>)}
        {field && <li>
          <form className="ask-field" data-branch data-chosen={typed ? true : undefined} onSubmit={write}>
            <label>{copy.know}<input name="words" defaultValue={typed} maxLength={200} autoComplete="off" /></label>
            <Button type="submit" className="ask-use">{copy.use}</Button>
          </form>
        </li>}
        {date && <li>
          <form className="ask-field" data-branch data-chosen={typed ? true : undefined} onSubmit={pickDate}>
            <label>{copy.date}<input type="date" value={day} onChange={(event) => setDay(event.target.value)} /></label>
            <Button type="submit" className="ask-use">{copy.useDate}</Button>
            {typed && <p>{typed}</p>}
          </form>
        </li>}
        <li>
          <button type="button" className="h-pick un" data-branch data-chosen={picked === null || undefined} aria-pressed={picked === null}
            onClick={() => choose(null)} {...lights(options.length + fields)}>{know.unsure}</button>
        </li>
      </ul>
    </div>
    <div className="ask-foot">
      {understood.length > 0 && <div className="ask-known">
        <p>{copy.understood}</p>
        <ul aria-label={copy.understood}>
          {understood.slice(0, 4).map((words) => <li key={words}>✓ {words}</li>)}
          {understood.length > 4 && <li>{copy.more(understood.length - 4)}</li>}
        </ul>
      </div>}
      {meanings > 1 && <p className="h-count" role="status"><b>{meanings}</b> {copy.could}</p>}
      <div className="ask-moves">
        {at > 0 && <Button className="txt" onClick={() => onStep(at - 1)}>{copy.back}</Button>}
        <Button className="txt" onClick={onNew}>{result.newMessage}</Button>
      </div>
    </div>
  </main>;
}
