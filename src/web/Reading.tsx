import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Button } from "./Buttons";
import { reading as copy } from "./copy";

/** Past this many words one phrase at a time would never finish, so the whole message settles instead. */
const LONG = 60;
const reduced = () => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
const count = (text: string) => text.split(/\s+/).filter(Boolean).length;
const EASE = "cubic-bezier(.16,1,.3,1)";

/** Their message cut where they paused, at most seven words at a time. */
export function phrases(source: string): string[] {
  const parts = (source.match(/[^.,!?\n।]+[.,!?।]*/g) ?? [source]).map((part) => part.trim()).filter(Boolean);
  return parts.flatMap((part) => {
    const words = part.split(/\s+/);
    const size = Math.ceil(words.length / Math.ceil(words.length / 7));
    return Array.from({ length: Math.ceil(words.length / size) }, (_, at) => words.slice(at * size, (at + 1) * size).join(" "));
  }).reduce<string[]>((lines, part) => {
    // A bare "Hi!" is not worth a screen of its own.
    if (lines.length && count(lines.at(-1)!) < 3) lines[lines.length - 1] += " " + part;
    else lines.push(part);
    return lines;
  }, []);
}

/** One phrase fills up to 80% of the width, never more than 112px tall. */
function Phrase({ text }: { text: string }) {
  const ref = useRef<HTMLQuoteElement>(null);
  useLayoutEffect(() => {
    const line = ref.current!;
    Object.assign(line.style, { fontSize: "112px", whiteSpace: "nowrap", width: "max-content", maxWidth: "none" });
    const room = getComputedStyle(line.parentElement!);
    const size = 112 * (line.parentElement!.clientWidth - parseFloat(room.paddingLeft) - parseFloat(room.paddingRight))
      / line.getBoundingClientRect().width;
    Object.assign(line.style, { fontSize: Math.min(112, Math.max(innerWidth < 900 ? 44 : 64, size)) + "px",
      whiteSpace: "", width: "", maxWidth: "" });
    line.animate([{ opacity: 0, transform: "translateY(.22em)" }, { opacity: 1, transform: "none" }], { duration: 260, easing: EASE });
  }, [text]);
  return <q ref={ref} className="phrase">{text}</q>;
}

/** Their words, arriving in order and then staying lit in a slow wave. */
function Settling({ source, still }: { source: string; still: boolean }) {
  const ref = useRef<HTMLParagraphElement>(null);
  const words = source.split(/(\s+)/);
  // At most about 120 moving pieces, however long the message is.
  const size = Math.max(1, Math.ceil(words.length / 240)) * 2;
  const groups = Array.from({ length: Math.ceil(words.length / size) }, (_, at) => words.slice(at * size, (at + 1) * size).join(""));
  useLayoutEffect(() => {
    const block = ref.current!;
    let font = innerWidth < 900 ? 24 : 32;
    do block.style.fontSize = font + "px";
    while (block.scrollHeight > innerHeight * .6 && --font > 15);
    if (still) return;
    const pieces = [...block.children];
    pieces.forEach((piece, at) => {
      const delay = at * 1900 / pieces.length;
      piece.animate([{ opacity: .4 }, { opacity: 1 }], { duration: 460, delay, fill: "backwards", easing: EASE });
      piece.animate([{ opacity: 1 }, { opacity: .45, offset: .1 }, { opacity: 1, offset: .3 }, { opacity: 1 }],
        { duration: 2600, delay: 2500 + delay, iterations: Infinity });
    });
  }, [still]);
  return <p ref={ref} className="settling">{groups.map((group, at) => <span key={at}>{group}</span>)}</p>;
}

/** The message on the result page is shown large, the light page opens out of it, and it travels to its place.
 *  Two copies move together: a light one on the night, and an ink one that only shows inside the opening. */
function fly(layer: HTMLElement, done: () => void): (() => void) | undefined {
  const page = document.querySelector<HTMLElement>(".result");
  const target = page?.querySelector<HTMLElement>(".source");
  if (!page || !target) return void done();
  const to = target.getBoundingClientRect();
  const font = parseFloat(getComputedStyle(target).fontSize);
  const copy = target.cloneNode(true) as HTMLElement;
  copy.classList.add("full", "carried");
  copy.setAttribute("aria-hidden", "true");
  copy.inert = true;
  layer.append(copy);
  let grow = Math.max(1, Math.min(.8 * innerWidth / to.width, 1.8));
  const size = () => Object.assign(copy.style, { width: to.width * grow + "px", fontSize: font * grow + "px" });
  size();
  // A long message stays at its own size and shows its beginning, as it will on the result.
  while (copy.offsetHeight > innerHeight * .64 && grow > 1) { grow = Math.max(1, grow - .05); size(); }
  const left = Math.max(12, (innerWidth - copy.offsetWidth) / 2);
  const top = Math.max(120, (innerHeight - copy.offsetHeight) / 2);
  // Long messages are cut off above the Skip button.
  const below = Math.max(-8, copy.offsetHeight - (innerHeight - 96 - top));
  Object.assign(copy.style, { left: left + "px", top: top + "px" });
  const status = layer.querySelector<HTMLElement>(".status")!;
  Object.assign(status.style, { position: "fixed", left: left + "px", right: "12px", bottom: innerHeight - top + 20 + "px", margin: "0" });
  // The rest of the page waits until their words have arrived, so nothing is ever written over.
  const rest = [...page.querySelectorAll(".result-top, .title, .wrote, .answer, .more")].map((part) => part.animate([{ opacity: 0 }, { opacity: 1 }],
    { duration: 200, delay: 960, fill: "backwards", easing: EASE }));
  const ink = copy.cloneNode(true) as HTMLElement;
  ink.classList.add("ink");
  page.append(ink);
  page.classList.add("opening");
  layer.classList.add("landing");

  copy.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160, easing: EASE });
  for (const mark of [...copy.querySelectorAll("mark"), ...ink.querySelectorAll("mark")]) {
    mark.animate([{ backgroundColor: "transparent", borderColor: "transparent", offset: 0 }],
      { duration: 240, delay: 60, fill: "backwards", easing: EASE });
  }
  const box = page.getBoundingClientRect();
  const x = left + copy.offsetWidth / 2, y = top + Math.min(copy.offsetHeight, innerHeight - top) / 2;
  const reach = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  const at = `at ${x - box.left}px ${y - box.top}px`;
  const opening = page.animate([{ clipPath: `circle(0px ${at})` }, { clipPath: `circle(${reach}px ${at})` }],
    { duration: 420, delay: 240, fill: "both", easing: "cubic-bezier(.6,0,.3,1)" });
  const move = { duration: 540, delay: 560, fill: "both" as const, easing: "cubic-bezier(.65,0,.2,1)" };
  const hidden = Math.max(0, copy.offsetHeight - to.height * grow);
  const path = [
    { transform: "none", clipPath: `inset(-20px -20px ${below}px -8px)` },
    { transform: `translate(${to.left - left}px, ${to.top - top}px) scale(${1 / grow})`, clipPath: `inset(-20px -20px ${hidden || -20}px -8px)` },
  ];
  copy.animate(path, move);
  ink.animate(path, move);
  rest.at(-1)!.onfinish = done;
  return () => {
    opening.cancel();
    for (const part of rest) part.cancel();
    ink.remove();
    page.classList.remove("opening");
  };
}

export function Reading({ source, arrived, landing, onSkip, onReady, onDone }: {
  source: string; arrived: string | null; landing: boolean; onSkip: () => void; onReady: () => void; onDone: () => void;
}) {
  const [still] = useState(reduced);
  const [turn, setTurn] = useState(0);
  const [slow, setSlow] = useState(false);
  const screen = useRef<HTMLDivElement>(null);
  const ends = useRef(0);
  const calls = useRef({ onReady, onDone });
  calls.current = { onReady, onDone };
  const long = count(source) > LONG;
  const lines = phrases(source);
  const phrase = lines[turn % Math.max(1, lines.length)] ?? "";

  useEffect(() => {
    // Focus the screen, so the next Tab reaches Skip and nothing is pressed by accident.
    screen.current?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
    const wait = setTimeout(() => setSlow(true), 6_000);
    return () => clearTimeout(wait);
  }, []);
  useEffect(() => {
    if (still || long || arrived !== null) return;
    const time = 420 + count(phrase) * 170;
    ends.current = performance.now() + time;
    const timer = setTimeout(() => setTurn((value) => value + 1), time);
    return () => clearTimeout(timer);
  }, [still, long, arrived, turn]);
  useEffect(() => {
    if (arrived === null) return;
    // The phrase on screen is allowed to finish, but the answer is never kept waiting for long.
    const timer = setTimeout(() => calls.current.onReady(), Math.min(400, Math.max(0, ends.current - performance.now())));
    return () => clearTimeout(timer);
  }, [arrived]);
  useLayoutEffect(() => {
    if (landing) return fly(screen.current!, () => calls.current.onDone());
  }, [landing]);

  return <div ref={screen} tabIndex={-1} className="reading" role="region" aria-label={copy.label}>
    <div className="night-sky" />
    <div className="stage">
      <p className="status" role="status">{arrived ?? (slow ? copy.slow : copy.waiting)}</p>
      {!landing && (long || still ? <Settling source={source} still={still} /> : <Phrase text={phrase} />)}
    </div>
    {/* What is really happening: details are covered before anything is sent, and quotes are checked once it is back. */}
    <ol className="steps" aria-hidden="true">
      {copy.steps.map((step, at) => {
        const now = arrived === null ? 1 : 2;
        return <li key={step} className={at < now || landing ? "done" : at === now ? "now" : ""}><i />{step}</li>;
      })}
    </ol>
    <Button className="txt skip" onClick={onSkip}>{copy.skip}</Button>
  </div>;
}
