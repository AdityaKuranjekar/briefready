import { useEffect, useRef } from "react";

export const FAST_MS = 10_000;
export const SLOW_MS = 60_000;
export const QUIET_MS = 5 * 60_000;

/** Calls `check` again and again while the page is visible. `check` says whether anything changed. */
export function createPoller(check: () => Promise<boolean>, visible: () => boolean, now: () => number = Date.now) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let changedAt = now();
  let failed = false;
  let running = false;
  let stopped = false;

  function wait() {
    clearTimeout(timer);
    if (stopped || !visible()) return;
    timer = setTimeout(() => void tick(), failed || now() - changedAt >= QUIET_MS ? SLOW_MS : FAST_MS);
  }
  async function tick() {
    clearTimeout(timer);
    if (stopped || running || !visible()) return;
    running = true;
    try {
      if (await check()) changedAt = now();
      failed = false;
    } catch {
      failed = true;
    }
    running = false;
    wait();
  }
  wait();
  return {
    /** The page was hidden or shown. Coming back checks at once. */
    visibility() {
      if (!visible()) return clearTimeout(timer);
      changedAt = now();
      void tick();
    },
    /** The person did something, so answers are worth checking often again. */
    touch() {
      changedAt = now();
      failed = false;
      wait();
    },
    stop() {
      stopped = true;
      clearTimeout(timer);
    },
  };
}

/** Polls while `active`. Returns a function to call after the person does something. */
export function useLive(active: boolean, check: () => Promise<boolean>): () => void {
  const latest = useRef(check);
  latest.current = check;
  const poller = useRef<ReturnType<typeof createPoller>>(undefined);
  useEffect(() => {
    if (!active) return;
    const made = createPoller(() => latest.current(), () => document.visibilityState === "visible");
    const onChange = () => made.visibility();
    document.addEventListener("visibilitychange", onChange);
    poller.current = made;
    return () => {
      document.removeEventListener("visibilitychange", onChange);
      made.stop();
    };
  }, [active]);
  return () => poller.current?.touch();
}
