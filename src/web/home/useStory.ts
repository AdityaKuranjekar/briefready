import { createContext, useContext, useEffect, useLayoutEffect, useRef } from "react";
import type { RefObject } from "react";
import { carry, ease, follow, restStop } from "./autopilot";
import { still } from "./motion";
import { LAST, SNAPS } from "./timeline";

/** Called while the page is moving. Return true to be called again on the next frame. */
export type Paint = (at: number, now: number, stage: DOMRect) => boolean | void;
export interface Story { painters: Set<Paint>; wake: () => void; goTo: (at: number, time?: number, wait?: number) => void }
export const StoryContext = createContext<Story | null>(null);
export const useStory = () => useContext(StoryContext)!;

export function usePaint(paint: Paint) {
  const { painters, wake } = useStory();
  const latest = useRef(paint);
  useLayoutEffect(() => {
    latest.current = paint;
    wake();
  });
  useLayoutEffect(() => {
    const call: Paint = (...given) => latest.current(...given);
    painters.add(call);
    wake();
    return () => { painters.delete(call); };
  }, [painters, wake]);
}

/** Turns scrolling into the eased clock every scene draws from. Nothing runs while the page is at rest. */
export function useClock(track: RefObject<HTMLDivElement | null>, stage: RefObject<HTMLDivElement | null>): Story {
  const story = useRef<Story | null>(null);
  const run = useRef(() => {});
  const glide = useRef((_at: number, _time?: number, _wait?: number, _pace?: (u: number) => number) => {});
  story.current ??= { painters: new Set(), wake: () => run.current(), goTo: (...to) => glide.current(...to) };

  useEffect(() => {
    let frame = 0, last = 0, shown: number | null = null, speed = 0;
    let gliding = 0, waiting = 0, idle = 0, finger = false, wheeled = false, seen = scrollY, direction = 1;
    const top = () => track.current!.getBoundingClientRect().top + scrollY;
    const unit = () => stage.current!.offsetHeight;
    const position = () => (scrollY - top()) / unit();
    let placed = -1;
    const jump = (y: number) => {
      window.scrollTo({ top: y, behavior: "instant" });
      placed = scrollY;
    };

    function tick(now: number) {
      frame = 0;
      const box = stage.current!.getBoundingClientRect();
      const target = Math.max(0, Math.min(LAST, position()));
      const calm = still();
      // Without motion the page rests on whole steps, halves inside "under the hood".
      const goal = !calm ? target : target > 5 && target < 7 ? Math.round(target * 2) / 2 : Math.round(target);
      if (calm || shown === null) shown = goal;
      else ({ at: shown, speed } = follow({ at: shown, speed }, goal, last ? Math.min(now - last, 50) : 16.7));
      if (Math.abs(goal - shown) < .0005 && Math.abs(speed) < .00005) { shown = goal; speed = 0; }
      stage.current!.dataset.at = shown.toFixed(4);
      let again = shown !== goal;
      for (const paint of story.current!.painters) again = paint(shown, now, box) === true || again;
      last = again ? now : 0;
      if (again) run.current();
    }
    run.current = () => { frame ||= requestAnimationFrame(tick); };

    /** Any touch of the controls by the visitor takes them back at once. */
    function cancel() {
      cancelAnimationFrame(gliding);
      clearTimeout(waiting);
      clearTimeout(idle);
      gliding = 0;
    }
    glide.current = (at, time = 650, wait = 0, pace = ease) => {
      cancel();
      if (still()) return jump(top() + at * unit());
      waiting = window.setTimeout(() => {
        const from = scrollY, to = top() + at * unit();
        let start = 0;
        const step = (now: number) => {
          start ||= now;
          const u = (now - start) / time;
          jump(from + (to - from) * pace(u));
          gliding = u < 1 ? requestAnimationFrame(step) : 0;
        };
        gliding = requestAnimationFrame(step);
      }, wait);
    };
    function settle() {
      // Never while they are in a message box or on one of its buttons: nothing moves as they type or send.
      // A turn of the wheel after that says they have moved on.
      if (finger || still() || (!wheeled && document.activeElement?.closest("form"))) return;
      const rest = restStop(position(), direction, SNAPS);
      if (rest) glide.current(rest.stop, rest.time, 0, carry);
    }
    const arm = () => {
      clearTimeout(idle);
      // The browser's own scroll has just ended. The drawing still trails it, so carrying on now shows no pause.
      idle = window.setTimeout(settle, 60);
    };
    const scrolled = () => {
      run.current();
      if (scrollY !== seen) direction = Math.sign(scrollY - seen);
      seen = scrollY;
      // A late event from the glide itself must not restart one the visitor just stopped.
      if (!gliding && scrollY !== placed) arm();
    };
    const press = () => { cancel(); wheeled = false; };
    const turn = () => { cancel(); wheeled = true; };
    const touch = () => { cancel(); finger = true; };
    const lift = () => { finger = false; arm(); };

    run.current();
    const listeners = [["scroll", scrolled], ["resize", run.current], ["wheel", turn], ["focusin", press], ["keydown", press], ["pointerdown", press],
      ["touchstart", touch], ["touchend", lift], ["touchcancel", lift]] as const;
    for (const [type, call] of listeners) addEventListener(type, call, { passive: true });
    void document.fonts.ready.then(() => run.current());
    return () => {
      cancel();
      cancelAnimationFrame(frame);
      for (const [type, call] of listeners) removeEventListener(type, call);
      run.current = () => {};
    };
  }, [stage, track]);

  return story.current;
}
