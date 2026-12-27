import { useEffect, useRef, useState } from "react";
import { Button } from "./Buttons";
import dot from "./art/dot.webp";
import wave from "./art/dot-wave.webp";
import read from "./art/dot-read.webp";
import puzzled from "./art/dot-puzzled.webp";
import point from "./art/dot-point.webp";
import cheer from "./art/dot-cheer.webp";
import sorry from "./art/dot-sorry.webp";

export const dotLines = {
  empty: [wave, "Paste it as it is. Typos too."],
  long: [wave, "Long one. Good, more clues."],
  short: [puzzled, "That's short. Got the full message?"],
  reading: [read, "Looking for what they asked for."],
  checking: [read, "Checking what their words support."],
  result: [point, "Start with this one. It changes the price most."],
  suggestion: [point, "I'll ask them to agree."],
  answered: [cheer, "Nice. That's ready to send."],
  copied: [cheer, "Off you go."],
  problem: [sorry, "Sorry, that didn't work. Your message is safe."],
} as const;
export type DotMoment = keyof typeof dotLines;
const hideKey = "briefready.hide-dot";
const eyes: Partial<Record<DotMoment, readonly [string, string, string, string]>> = {
  empty: ["43.1%", "49.5%", "65.6%", "47.8%"],
  long: ["43.1%", "49.5%", "65.6%", "47.8%"],
  short: ["38.9%", "51.7%", "60%", "45.5%"],
  reading: ["40.6%", "51.7%", "61.4%", "49.1%"],
  checking: ["40.6%", "51.7%", "61.4%", "49.1%"],
  problem: ["40.6%", "53.6%", "62.8%", "52%"],
};

export function Dot({ moment, home = false }: { moment: DotMoment | null; home?: boolean }) {
  const [hidden, setHidden] = useState(() => {
    try { return localStorage.getItem(hideKey) === "yes"; } catch { return false; }
  });
  const figure = useRef<HTMLDivElement>(null);
  const [src, line] = moment ? dotLines[moment] : [dot, ""];
  const [lx, ly, rx, ry] = (moment && eyes[moment]) || ["38.6%", "51.3%", "64.1%", "49.5%"];

  useEffect(() => {
    if (!home || hidden) return;
    const media = matchMedia("(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)");
    const element = figure.current;
    function track(event: PointerEvent) {
      if (!element || !media.matches) return;
      const box = element.getBoundingClientRect();
      element.style.setProperty("--look-x", `${Math.max(-1.2, Math.min(1.2, (event.clientX - box.x - box.width / 2) / 140))}px`);
      element.style.setProperty("--look-y", `${Math.max(-1.2, Math.min(1.2, (event.clientY - box.y - box.height / 2) / 140))}px`);
    }
    window.addEventListener("pointermove", track, { passive: true });
    return () => window.removeEventListener("pointermove", track);
  }, [home, hidden]);

  if (hidden) return null;
  return <aside className={`dot ${home ? "dot-home" : ""}`} aria-label="Dot">
    <div className="dot-figure" ref={figure} tabIndex={0} role="img" aria-label="Dot">
      <img src={src} alt="" width={moment ? 640 : 900} height={moment ? 640 : 900} loading={home ? "eager" : "lazy"} />
      {home && <span className="dot-eyes" aria-hidden="true">
        <span className="dot-eye" style={{ left: lx, top: ly }} />
        <span className="dot-eye" style={{ left: rx, top: ry }} />
      </span>}
    </div>
    <div className={"dot-content" + (!line ? " silent" : "")}>
      <div className="dot-line" role={moment === "reading" || moment === "checking" ? undefined : "status"}>{line && <p>{line}</p>}</div>
      <div className="dot-controls">
        {line && typeof window !== "undefined" && "speechSynthesis" in window &&
          <Button aria-label="Read Dot’s message aloud" onClick={() => {
            window.speechSynthesis.cancel();
            window.speechSynthesis.speak(new SpeechSynthesisUtterance(line));
          }}><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M3 9v6h4l5 4V5L7 9H3Zm13 0a4 4 0 0 1 0 6m2-9a8 8 0 0 1 0 12" /></svg></Button>}
        <Button aria-label="Hide Dot permanently" onClick={() => {
          try { localStorage.setItem(hideKey, "yes"); } catch { /* This visit still respects the dismissal. */ }
          window.speechSynthesis?.cancel();
          setHidden(true);
        }}>×</Button>
      </div>
    </div>
  </aside>;
}
