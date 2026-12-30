import { useRef, useState } from "react";
import type { CSSProperties } from "react";
import { Button } from "../Buttons";
import { letter as copy } from "../copy";
import { trades, type Trade } from "../trades";
import { COLOURS } from "./drawJobs";
import type { Picks } from "./graph";
import { letterFor, listed } from "./letter";
import { still } from "./motion";
import { Scene } from "./Scene";
import { mix, smooth } from "./timeline";
import { usePaint } from "./useStory";

const INK = ["#0b6b47", "#8a4f00", "#b01f5a"];
const tint = (phrase: number) => ({ "--c": COLOURS[phrase], "--t": INK[phrase] }) as CSSProperties;

/** Each phrase leaves the message and its line ends in what it became: a question, or what is already known. */
export function Reply({ trade, picks, centre }: { trade: Trade; picks: Picks; centre: () => [number, number] }) {
  const { words } = trades[trade];
  const { open, known } = letterFor(words, picks);
  const root = useRef<HTMLDivElement>(null);
  const [copied, setCopied] = useState({ text: "", ok: false, failed: false });
  const title = open.length ? copy.title(open.length) : copy.nothing;
  const lines = [copy.hello + " " + copy.so(copy.need[trade]), known.length ? (open.length ? copy.know : copy.pricing)(listed(known)) : "",
    open.length ? copy.ask : ""].filter(Boolean);
  const text = [...lines, ...open.map(({ text }, i) => i + 1 + ". " + text)].join("\n");
  const done = copied.text === text && copied.ok;

  async function copyText() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied({ text, ok: true, failed: false });
    } catch {
      setCopied({ text, ok: false, failed: true });
    }
  }

  usePaint((at, _now, stage) => {
    if (at < 3 || at > 4.95) return;
    const box = root.current!;
    const card = box.querySelector<HTMLElement>(".h-letter")!;
    const fly = still() ? 1 : smooth(at, 3.1, 3.9);
    const rise = still() ? 0 : 1 - smooth(at, 3.03, 3.75);
    // Leaving: the card travels to where the first sheet lies and takes its colour, while the rest lets go.
    const away = still() ? 0 : smooth(at, 4.05, 4.4);
    const gone = smooth(at, 4.03, 4.28);
    card.style.transform = "none";
    const flat = card.getBoundingClientRect();
    const sheet = document.querySelector(".h-hood .h-sheet")!.getBoundingClientRect();
    if (away) card.style.transform = `translate(${mix(0, sheet.left - flat.left, away)}px,${mix(0, sheet.top - flat.top, away)}px) scale(${mix(1, sheet.width / flat.width, away)},${mix(1, sheet.height / flat.height, away)})`;
    else if (rise) card.style.transform = `translateY(${rise * stage.height * .42}px)`;
    card.style.setProperty("--to-sheet", String(smooth(at, 4.24, 4.42)));
    const message = document.querySelectorAll(".h-jobs .h-top b");
    box.querySelectorAll<HTMLElement>(".h-chip-from").forEach((chip, phrase) => {
      chip.style.transform = "none";
      const to = chip.getBoundingClientRect(), from = message[phrase]!.getBoundingClientRect();
      const u = smooth(fly, phrase * .08, .84 + phrase * .08);
      if (u < 1) chip.style.transform = `translate(${mix(from.left - to.left, 0, u)}px,${mix(from.top - to.top, 0, u)}px) scale(${mix(from.height / to.height, 1, u)})`;
    });
    // The heading slides in and out from the left, and the phrases follow the card. Nothing simply fades.
    const arrived = still() ? 1 : smooth(at, 3.65, 3.95);
    const heading = box.querySelector<HTMLElement>("h2")!;
    heading.style.visibility = arrived * (1 - gone) ? "" : "hidden";
    heading.style.transform = arrived < 1 || gone ? `translateX(${(gone + (1 - arrived)) * -stage.width * .6}px)` : "";
    for (const part of box.querySelectorAll<HTMLElement>("svg, .h-froms")) part.style.visibility = gone < 1 ? "" : "hidden";
    box.querySelector<HTMLElement>(".h-froms")!.style.transform = gone ? `translateX(${-gone * stage.width * .6}px)` : "";
    const reach = still() ? 1 : smooth(at, 3.03, 3.4) * (1 - gone);
    const narrow = stage.width < 900;
    const letter = box.querySelector(".h-letter")!.getBoundingClientRect();
    const row = box.querySelector(".h-froms")!.getBoundingClientRect();
    box.querySelectorAll<SVGPathElement>("path").forEach((path, phrase) => {
      const chip = box.querySelectorAll(".h-chip-from")[phrase]!.getBoundingClientRect();
      const end = box.querySelector(`[data-phrase="${phrase}"]`);
      // On a phone a settled answer sits beside its phrase, so it needs no line.
      if (!end || (narrow && end.matches(".h-known"))) return path.setAttribute("d", "");
      const goal = end.getBoundingClientRect();
      const tx = goal.left - stage.left - 4, ty = goal.top + Math.min(goal.height / 2, 18) - stage.top;
      const y = chip.top + chip.height / 2 - stage.top;
      const x = chip.right - stage.left + 4, pull = (tx - x) * .55;
      const margin = letter.left - stage.left - 4 - (2 - phrase) * 5, under = row.bottom - stage.top + 3 + phrase * 3;
      path.setAttribute("d", narrow
        ? `M${chip.left - stage.left + 12 + phrase * 4} ${chip.bottom - stage.top}V${under}H${margin}V${ty}H${tx}`
        : `M${x} ${y}C${x + pull} ${y} ${tx - pull} ${ty} ${tx} ${ty}`);
      path.style.strokeDashoffset = String(1 - smooth(reach, phrase * .1, .8 + phrase * .1));
    });
  });

  return <Scene index={2} stop={4} name="reply" label={title} centre={centre}>
    <div ref={root} className="h-answer">
      <h2>{title}<span className="sr-only">{copy.example}</span></h2>
      <svg aria-hidden="true">{words.map(({ text }, phrase) => <path key={text} pathLength={1} stroke={COLOURS[phrase]} />)}</svg>
      <ul className="h-froms" aria-hidden="true">
        {words.map(({ text }, phrase) => <li key={text} style={tint(phrase)}>
          <span className="h-chip-from">{text}</span>
          {open.length > 0 && known.find((each) => each.phrase === phrase) &&
            <span className="h-known" data-phrase={phrase}>✓ {known.find((each) => each.phrase === phrase)!.text}</span>}
        </li>)}
      </ul>
      <div className="h-letter">
        {lines.map((line) => <p key={line}>{line}</p>)}
        {open.length > 0 ? <ol>{open.map(({ phrase, text }) => <li key={phrase} data-phrase={phrase} style={tint(phrase)}>{text}</li>)}</ol>
          : <ul className="h-marks">{known.map(({ phrase, text }) => <li key={phrase} data-phrase={phrase} style={tint(phrase)}>{text}</li>)}</ul>}
        <Button className={"h-copy" + (done ? " done" : "")} onClick={copyText}>{done ? "✓ " + copy.copied : copy.copy}</Button>
        <p role="status" className="sr-only">{done ? copy.copied : ""}</p>
        {copied.failed && <p role="alert">{copy.failed}</p>}
      </div>
    </div>
  </Scene>;
}
