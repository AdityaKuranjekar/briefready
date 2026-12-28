import { clamp } from "./timeline";

export const ease = (u: number) => { const t = clamp(u); return t < .5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2; };

/** Where the drawn position is after dt ms of catching up with the scroll position. The same at any frame rate. */
export const follow = (shown: number, goal: number, dt: number) => goal + (shown - goal) * Math.exp(-dt / 120);

/** The finished screen to glide to from between two, or null when already resting on one. */
export function restStop(at: number, direction: number, stops: readonly number[]) {
  const after = stops.findIndex((stop) => stop > at - .01);
  if (after <= 0 || Math.abs(stops[after]! - at) < .01) return null;
  const low = stops[after - 1]!, high = stops[after]!;
  const passed = direction >= 0 ? (at - low) / (high - low) : (high - at) / (high - low);
  const stop = passed >= .25 === direction >= 0 ? high : low;
  return { stop, time: 500 + 200 * Math.abs(stop - at) / (high - low) };
}
