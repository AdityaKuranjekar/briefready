export const STRANDS = 27;

/** Strand k comes in from the right edge and ends at the paste box. */
export function strand(k: number, width: number, height: number, into: [number, number], grown: number): [number, number][] {
  const spread = (k - (STRANDS - 1) / 2) / (STRANDS - 1);
  // A phone has no room beside the box, so the strands rise from under it.
  const narrow = width < 900;
  const from: [number, number] = narrow ? [width * (.5 + spread * 1.2), height - 90] : [width + 10, height * (.56 + spread * 1.1)];
  const pull = (from[0] - into[0]) * .55, rise = (from[1] - into[1]) * .55;
  return Array.from({ length: 33 }, (_, step) => {
    const m = step / 32 * grown, n = 1 - m;
    const a = n * n * n, b = 3 * n * n * m, c = 3 * n * m * m, d = m * m * m;
    return narrow
      ? [(a + b) * from[0] + (c + d) * into[0], a * from[1] + b * (from[1] - rise) + c * (into[1] + rise) + d * into[1]]
      : [a * from[0] + b * (from[0] - pull) + c * (into[0] + pull) + d * into[0], (a + b) * from[1] + (c + d) * into[1]];
  });
}
