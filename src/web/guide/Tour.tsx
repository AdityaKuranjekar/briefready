import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Button } from "../Buttons";
import { TOUR_STEPS, type TourStep } from "./steps";
import "./guide.css";

export const SEEN_KEY = "briefready.guide.tour.v1";

export function tourSeen(): boolean {
  try { return localStorage.getItem(SEEN_KEY) !== null; } catch { return false; }
}
function markSeen() {
  try { localStorage.setItem(SEEN_KEY, "seen"); } catch { /* It only changes how the button looks. */ }
}

/** The next step in that direction whose element is on screen, or -1. */
export function nextStepAt(count: number, from: number, by: 1 | -1, there: (at: number) => boolean): number {
  for (let at = from + by; at >= 0 && at < count; at += by) if (there(at)) return at;
  return -1;
}

function find(selector: string): HTMLElement | null {
  for (const part of selector.split(",")) {
    for (const element of document.querySelectorAll<HTMLElement>(part.trim())) {
      // A closed section or a hidden panel counts as missing.
      if (element.getClientRects().length && (element.checkVisibility?.({ visibilityProperty: true }) ?? true)) return element;
    }
  }
  return null;
}

const GAP = 12;

/** Beside the element when there is room, else below it, else above it, else along the bottom. A narrow screen uses the top or bottom edge. */
export function placeCard(target: { top: number; bottom: number; left: number; right?: number }, card: { width: number; height: number }, view: { width: number; height: number }) {
  const left = Math.max(GAP, Math.min(target.left, view.width - card.width - GAP));
  const bottom = view.height - card.height - GAP;
  if (view.width < 600) {
    // The top edge only when the element is low and the card fits above where it starts.
    const lower = target.bottom > bottom && target.top >= card.height + GAP * 2;
    return { left: GAP, top: lower ? GAP : bottom };
  }
  if (target.right !== undefined && target.right + GAP * 2 + card.width <= view.width) {
    return { left: target.right + GAP * 2, top: Math.max(GAP, Math.min(target.top, bottom)) };
  }
  if (target.bottom + GAP <= bottom) return { left, top: Math.max(GAP, target.bottom + GAP) };
  if (target.top - GAP - card.height >= GAP) return { left, top: Math.min(bottom, target.top - GAP - card.height) };
  return { left: view.width - card.width - GAP, top: bottom };
}

/** The button that starts the tour. The tour never starts by itself. */
export function ShowMeHow({ onClick }: { onClick: () => void }) {
  return <Button className={"guide-start " + (tourSeen() ? "txt" : "line")} onClick={onClick}>Show me how</Button>;
}

/** Keep this mounted outside the screens, so it stays while the person moves from one to the next. */
export function Tour({ open, onClose, steps = TOUR_STEPS }: { open: boolean; onClose: () => void; steps?: TourStep[] }) {
  return open ? <Card steps={steps} onClose={onClose} /> : null;
}

function Card({ steps, onClose }: { steps: TourStep[]; onClose: () => void }) {
  const exists = (at: number) => find(steps[at]!.selector) !== null;
  const [at, setAt] = useState(() => Math.max(0, nextStepAt(steps.length, -1, 1, exists)));
  const [, redraw] = useState(0);
  const card = useRef<HTMLDivElement>(null);
  const step = steps[at]!;
  const next = nextStepAt(steps.length, at, 1, exists);
  const back = nextStepAt(steps.length, at, -1, exists);
  const waiting = Boolean(step.hold) && at + 1 < steps.length && !exists(at + 1);
  const waited = useRef(false);

  const keys = useRef<(event: KeyboardEvent) => void>(() => {});
  keys.current = (event) => {
    // A dialog or menu that is open on top gets the key first.
    if (event.defaultPrevented || document.querySelector('dialog[open], [aria-modal="true"]')) return;
    if (event.key === "Escape") return onClose();
    // Arrows only while the card has focus, so fields and tabs keep theirs.
    if (!card.current?.contains(document.activeElement)) return;
    if (event.key === "ArrowRight" && next >= 0 && !waiting) setAt(next);
    else if (event.key === "ArrowLeft" && back >= 0) setAt(back);
    else return;
    event.preventDefault();
  };

  useEffect(() => {
    markSeen();
    const before = document.activeElement as HTMLElement | null;
    const onKey = (event: KeyboardEvent) => keys.current(event);
    let frame = 0;
    const later = () => { frame ||= requestAnimationFrame(() => { frame = 0; redraw((n) => n + 1); }); };
    // Screens arrive and leave while the tour is open. Our own changes are ignored, or this would never rest.
    const watch = new MutationObserver((changes) => {
      if (changes.some((change) => !card.current?.contains(change.target) && change.attributeName !== "data-guide-on")) later();
    });
    watch.observe(document.body, { subtree: true, childList: true, attributes: true });
    addEventListener("keydown", onKey);
    addEventListener("resize", later);
    addEventListener("scroll", later, true);
    return () => {
      cancelAnimationFrame(frame);
      watch.disconnect();
      removeEventListener("keydown", onKey);
      removeEventListener("resize", later);
      removeEventListener("scroll", later, true);
      if (before?.isConnected) before.focus({ preventScroll: true });
    };
  }, []);

  // Each step: bring the element into view and move focus to the card.
  useEffect(() => {
    waited.current = false;
    const element = find(step.selector);
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const tall = element && element.getBoundingClientRect().height > innerHeight * .5;
    // The home page turns scrolling into its story, so what is already in view stays where it is.
    const box = element?.getBoundingClientRect();
    const seen = box && box.top >= 0 && box.bottom <= innerHeight;
    if (!seen) element?.scrollIntoView({ block: tall ? "start" : "center", behavior: still ? "instant" : "smooth" });
    card.current?.focus({ preventScroll: true });
  }, [step]);

  useEffect(() => {
    if (waiting) waited.current = true;
    else if (waited.current && next === at + 1) setAt(next);
  }, [waiting, next, at]);

  // Runs after every draw: the outline and the card follow the element.
  useLayoutEffect(() => {
    const element = find(step.selector);
    const box = card.current!;
    element?.setAttribute("data-guide-on", "");
    const size = { width: box.offsetWidth, height: box.offsetHeight };
    const view = { width: document.documentElement.clientWidth, height: innerHeight };
    const spot = element ? placeCard(element.getBoundingClientRect(), size, view)
      : { left: Math.max(GAP, view.width - size.width - GAP), top: view.height - size.height - GAP };
    box.style.left = spot.left + "px";
    box.style.top = spot.top + "px";
    return () => element?.removeAttribute("data-guide-on");
  });

  // While it waits and its element has left the screen, the card shrinks to stay out of the way.
  const away = waiting && !find(step.selector);

  return <div ref={card} className="guide-card" role="dialog" aria-modal="false" aria-labelledby="guide-title" aria-describedby={waiting ? undefined : "guide-body"} tabIndex={-1}>
    <p className="guide-count">Step {at + 1} of {steps.length}</p>
    <h2 id="guide-title" hidden={away}>{step.title}</h2>
    <p id="guide-body" hidden={waiting}>{step.body}</p>
    {waiting && <p role="status">{away ? step.away ?? step.hold : step.hold}</p>}
    <div className="guide-actions">
      {back >= 0 && <Button className="guide-line" onClick={() => setAt(back)}>Back</Button>}
      {!waiting && <Button className="guide-main" onClick={() => next >= 0 ? setAt(next) : onClose()}>{next >= 0 ? "Next" : "Done"}</Button>}
      <Button className="guide-skip" onClick={onClose}>Skip</Button>
    </div>
  </div>;
}
