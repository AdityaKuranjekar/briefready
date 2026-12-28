import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { mask } from "../privacy/mask";
import { visibleText } from "../privacy/readable";
import { Button } from "./Buttons";
import { reading as copy } from "./copy";
import "./reading.css";

export interface Phrase { start: number; end: number; text: string }

const MOST_WORDS = 7, MOST_LETTERS = 48;
/** A fast answer still gives this long to see what happened, before the result is built. */
const SHORTEST = 1500;
const media = (query: string) => typeof matchMedia !== "undefined" && matchMedia(query).matches;

/** Their message cut where they paused, a few words at a time, with where each piece sits. */
export function pickPhrases(source: string): Phrase[] {
  const groups: { start: number; end: number }[][] = [];
  let group: { start: number; end: number }[] = [];
  // A very long unbroken string is cut up too, so that it can never fill the screen.
  const words = [...source.matchAll(new RegExp(`\\S{1,${MOST_LETTERS}}`, "g"))].map((word) => ({ start: word.index, end: word.index + word[0].length }));
  words.forEach((word, at) => {
    if (group.length && word.end - group[0]!.start > MOST_LETTERS) { groups.push(group); group = []; }
    group.push(word);
    const pause = /[.,!?।]$/.test(source.slice(word.start, word.end)) || source.slice(word.end, words[at + 1]?.start).includes("\n");
    // A bare "Hi!" is not worth a line of its own.
    if (group.length >= MOST_WORDS || pause && group.length >= 3) { groups.push(group); group = []; }
  });
  if (group.length) {
    const before = groups.at(-1);
    if (before && group.length < 3 && before.length + group.length <= MOST_WORDS + 1) before.push(...group);
    else groups.push(group);
  }
  return groups.map((all) => {
    const start = all[0]!.start, end = all.at(-1)!.end;
    return { start, end, text: source.slice(start, end).replace(/\s+/g, " ") };
  });
}

/** Where the details that are covered before sending sit in the message. */
function coveredIn(source: string) {
  return mask(source).entries.flatMap(({ value }) => {
    const found: [number, number][] = [];
    for (let at = source.indexOf(value); at >= 0; at = source.indexOf(value, at + value.length)) found.push([at, at + value.length]);
    return found;
  }).sort(([a], [b]) => a - b);
}

function Words({ source, phrase, covered }: { source: string; phrase: Phrase; covered: [number, number][] }) {
  const parts = [];
  let done = phrase.start;
  for (const [start, end] of covered) {
    const from = Math.max(start, done), to = Math.min(end, phrase.end);
    if (from >= to) continue;
    parts.push(source.slice(done, from), <span className="covered" key={from}>{source.slice(from, to)}</span>);
    done = to;
  }
  parts.push(source.slice(done, phrase.end));
  // An opening quote mark hangs outside the text edge.
  return <span className={/^["'“‘]/.test(phrase.text) ? "phrase hang" : "phrase"}>{parts}</span>;
}

/** Every line and dot is drawn into the one point where the next screen's graph begins. */
function gather(screen: HTMLElement) {
  // The questions page marks where its graph begins. The reply page has none, so the same place is used.
  const root = document.querySelector("[data-root]")?.getBoundingClientRect();
  const x = root?.width ? root.left + root.width / 2 : innerWidth * .37;
  const y = root?.width ? root.top + root.height / 2 : innerHeight * .45;
  Object.assign(screen.querySelector<HTMLElement>(".seed")!.style, { left: x - 7 + "px", top: y - 7 + "px" });
  const easing = "cubic-bezier(.65,0,.2,1)";
  const move = { duration: 460, fill: "forwards" as const, easing };
  // Their message is the same words on both screens, so it moves up from the list to its new place.
  const said = screen.querySelector(".said")?.getBoundingClientRect();
  const message = document.querySelector<HTMLElement>(".ask-said, .result .wrote");
  if (said && message) {
    const to = message.getBoundingClientRect();
    message.animate([{ transform: `translate(${said.left - to.left}px, ${said.top - to.top}px)` }, { transform: "none" }],
      { duration: 300, easing: "cubic-bezier(.16,1,.3,1)" });
  }
  // The title waits for the message to pass, so the two are never written over each other.
  for (const part of document.querySelectorAll(".ask-title, .ask-foot")) {
    part.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, delay: 180, fill: "backwards" });
  }
  for (const line of screen.querySelectorAll<HTMLElement>(".ray")) {
    const box = line.getBoundingClientRect();
    if (!box.width && !box.height) continue;
    const down = line.parentElement!.classList.contains("drop");
    const left = down ? box.left + box.width / 2 : box.left, top = down ? box.top : box.top + box.height / 2;
    line.animate([{ transform: "none" }, { transform: `translate(${x - left}px, ${y - top}px) ${down ? "scaleY" : "scaleX"}(0)` }], move);
  }
  for (const dot of screen.querySelectorAll<HTMLElement>(".end")) {
    const box = dot.getBoundingClientRect();
    if (!box.width) continue;
    dot.animate([{ transform: "none" }, { transform: `translate(${x - box.left - box.width / 2}px, ${y - box.top - box.height / 2}px)` }], move);
  }
}

export function Reading({ source, arrived, landing, onSkip, onReady, onDone }: {
  source: string; arrived: string | null; landing: boolean; onSkip: () => void; onReady: () => void; onDone: () => void;
}) {
  const [still] = useState(() => media("(prefers-reduced-motion: reduce)"));
  const [room] = useState(() => {
    if (media("(max-width: 899px)")) return innerHeight < 740 ? 4 : 6;
    return innerHeight < 720 ? 6 : 8;
  });
  const text = useMemo(() => visibleText(source), [source]);
  const lines = useMemo(() => pickPhrases(text), [text]);
  const covered = useMemo(() => coveredIn(text), [text]);
  const [hidden, setHidden] = useState(still);
  const [turn, setTurn] = useState(0);
  const [slow, setSlow] = useState(false);
  const [found, setFound] = useState<Set<number> | null>(null);
  const [leaving, setLeaving] = useState(false);
  const screen = useRef<HTMLDivElement>(null);
  const began = useRef(performance.now());
  const calls = useRef({ onReady, onDone });
  calls.current = { onReady, onDone };

  const pages = Math.max(1, Math.ceil(lines.length / room));
  const page = turn % pages;
  const shown = lines.slice(page * room, (page + 1) * room);

  useEffect(() => {
    // Focus the screen, so the next Tab reaches Skip and nothing is pressed by accident.
    screen.current?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
    const cover = setTimeout(() => setHidden(true), 600);
    const wait = setTimeout(() => setSlow(true), 8_000);
    return () => { clearTimeout(cover); clearTimeout(wait); };
  }, []);
  // A long message moves on to the next part once the light has passed over this one.
  useEffect(() => {
    if (still || pages === 1 || arrived !== null) return;
    const timer = setTimeout(() => setTurn((value) => value + 1), 1600 + room * 400);
    return () => clearTimeout(timer);
  }, [still, pages, arrived, turn, room]);
  useEffect(() => {
    if (arrived === null) return;
    const timer = setTimeout(() => calls.current.onReady(), Math.max(0, SHORTEST - (performance.now() - began.current)));
    return () => clearTimeout(timer);
  }, [arrived]);
  // The questions or the reply are now on the page underneath. Only the words they really marked get a tick.
  useLayoutEffect(() => {
    if (!landing) return;
    if (still) return void calls.current.onDone();
    let cursor = 0;
    const quotes = [...document.querySelectorAll(".ask-said .h-phrase, .ask-known li, .result mark")].flatMap((mark) => {
      const quote = (mark.textContent ?? "").replace(/^✓ /, "");
      let at = text.indexOf(quote, cursor);
      if (at < 0) at = text.indexOf(quote);
      if (!quote || at < 0) return [];
      cursor = at + quote.length;
      return [{ start: at, end: cursor }];
    });
    const ticked = new Set(lines.flatMap((line, at) => quotes.some((quote) => quote.start < line.end && quote.end > line.start) ? [at] : []));
    setFound(ticked);
    setHidden(true);
    const first = [...ticked][0];
    if (first !== undefined && ![...ticked].some((at) => Math.floor(at / room) === page)) setTurn(Math.floor(first / room));
    let fade: Animation | undefined;
    const draw = setTimeout(() => { setLeaving(true); gather(screen.current!); }, 500);
    const end = setTimeout(() => {
      fade = screen.current!.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 240, fill: "forwards", easing: "ease-out" });
      fade.onfinish = () => calls.current.onDone();
    }, 980);
    return () => { clearTimeout(draw); clearTimeout(end); fade?.cancel(); };
  }, [landing]);

  const now = found ? 3 : arrived !== null ? 2 : hidden ? 1 : 0;
  const steps = [covered.length ? copy.steps[0] : copy.noDetails, copy.steps[1], copy.steps[2]];
  const nth = (at: number) => ({ "--i": at }) as CSSProperties;

  return <div ref={screen} tabIndex={-1} className={"reading" + (landing ? " landing" : "") + (leaving ? " leaving" : "")} role="region" aria-label={copy.label}>
    <div className="night-sky" />
    <div className="stage">
      <p className="status" role="status">{arrived ?? (slow ? copy.slow : copy.waiting)}</p>
      <ul key={page} className={"said" + (shown.length > 5 ? " many" : "")}
        style={{ "--round": Math.max(2.8, shown.length * .4 + 1.2) + "s" } as CSSProperties}>
        {shown.map((line, at) => <li key={line.start} className={"c" + (at % 3 + 1)} style={nth(at)}>
          <span className="words">
            <Words source={text} phrase={line} covered={covered} />
            <svg className="tick" viewBox="0 0 16 16" aria-hidden="true">
              {found?.has(page * room + at) && <path d="M3 8.5 6.5 12 13 4.5" pathLength="1" />}
            </svg>
          </span>
          <span className="track" aria-hidden="true"><i className="ray" /><b className="end" /></span>
        </li>)}
      </ul>
      {/* On a phone there is no room beside the words, so the lines go down. */}
      <div key={"down" + page} className="drops" aria-hidden="true">
        {shown.map((line, at) => <span className={"drop c" + (at % 3 + 1)} key={line.start} style={nth(at)}><i className="ray" /><b className="end" /></span>)}
      </div>
    </div>
    <i className="seed" aria-hidden="true" />
    {/* What is really happening: details are covered before anything is sent, and quotes are checked once it is back. */}
    <ol className="steps">
      {steps.map((step, at) => <li key={at} className={at < now ? "done" : at === now ? "now" : ""} aria-current={at === now ? "step" : undefined}>
        <i aria-hidden="true" />{step}<span className="sr-only">{at < now ? copy.stepDone : at === now ? copy.stepNow : ""}</span>
      </li>)}
    </ol>
    <Button className="txt skip" onClick={onSkip}>{copy.skip}</Button>
  </div>;
}
