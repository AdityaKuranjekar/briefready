/** The page's clock: scroll position counted in screens of the pinned stage.
 *  0 start, 1 to 3 the three questions, 4 reply, 5 to 7 under the hood, 8 prices, 9 end. */
export const LAST = 9;
export const SNAPS = [0, 1, 2, 3, 4, 5, 5.5, 6, 6.5, 7, 8, LAST];

export const clamp = (value: number, low = 0, high = 1) => Math.max(low, Math.min(high, value));
export const mix = (from: number, to: number, by: number) => from + (to - from) * by;
export const smooth = (value: number, from = 0, to = 1) => {
  const u = clamp((value - from) / (to - from));
  return u * u * (3 - 2 * u);
};

/** When each scene's circle opens: start, forks, reply, money, hood, end. */
const WIPES = [null, [.12, .88], [3.02, 3.03], [4.36, 4.84], [7.18, 7.82], [8.18, 8.82]] as const;

/** How far scene n has opened over the one before it, 0 to 1. Without motion it switches half way. */
export function reveal(scene: number, at: number, still = false): number {
  const wipe = WIPES[scene];
  if (!wipe) return 1;
  return still ? Number(at >= (wipe[0] + wipe[1]) / 2) : smooth(at, wipe[0], wipe[1]);
}

/** The camera on the tree: 0, 1 and 2 are the three forks. */
export const dive = (at: number) => clamp(at - 1, 0, 2);
/** Which fork's question is on screen, or -1 between them. */
export const forkAt = (at: number) => {
  const fork = Math.round(at) - 1;
  return fork >= 0 && fork < 3 && Math.abs(at - fork - 1) < .3 ? fork : -1;
};
export const sheetsOpen = (at: number) => smooth(at, 4.9, 5);
export const sheetAt = (at: number) => clamp(Math.round((at - 5) * 2), 0, 4);
/** The sheet held up, as a smooth number: 1.5 is half way from the second to the third. */
export function sheetPlace(at: number) {
  const steps = clamp((at - 5) * 2, 0, 4), whole = Math.floor(steps);
  return whole + smooth(steps - whole, .1, .9);
}
