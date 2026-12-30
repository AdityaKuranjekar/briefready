import { clamp } from "./timeline";

export const ease = (u: number) => { const t = clamp(u); return (1 - Math.cos(Math.PI * t)) / 2; };

const PULL = .014;
export interface Moving { at: number; speed: number }
/** Where the drawn position is after dt ms of catching up with the scroll position. It keeps its speed from frame to
 *  frame, so it starts and stops gently and never overshoots. The same at any frame rate. */
export function follow({ at, speed }: Moving, goal: number, dt: number): Moving {
  const gap = at - goal, push = speed + PULL * gap, fade = Math.exp(-PULL * dt);
  return { at: goal + (gap + push * dt) * fade, speed: (speed - PULL * push * dt) * fade };
}

/** The finished screen to glide to from between two, or null when already resting on one. */
export function restStop(at: number, direction: number, stops: readonly number[]) {
  const after = stops.findIndex((stop) => stop > at - .01);
  if (after <= 0 || Math.abs(stops[after]! - at) < .01) return null;
  const low = stops[after - 1]!, high = stops[after]!;
  const passed = direction >= 0 ? (at - low) / (high - low) : (high - at) / (high - low);
  const stop = passed >= .25 === direction >= 0 ? high : low;
  return { stop, time: 750 + 250 * Math.abs(stop - at) / (high - low) };
}
