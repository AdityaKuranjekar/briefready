/** One fixed picture for all three questions: three choices in a column, nine job ends behind each,
 *  all 27 ends evenly spaced. Only the colour and the lit part change from question to question. */
export type Point = [number, number];
export const ENDS = 27;

export interface Layout {
  narrow: boolean; root: Point; boxX: number; boxW: number; midX: number; endX: number;
  /** Top of the first end and bottom of the last. */
  top: number; bottom: number;
}

/** `top` and `foot` are where the words above and below the graph end, on narrow screens. */
export function jobsLayout(width: number, height: number, top = height * .4, foot = height - 110): Layout {
  if (width < 900) {
    const boxW = Math.min(520, width - 92);
    const boxX = 44;
    const rest = width - boxX - boxW;
    return { narrow: true, root: [14, (top + foot - 56) / 2], boxX, boxW, midX: boxX + boxW + rest * .45, endX: width - 8, top: top + 4, bottom: foot - 60 };
  }
  const boxX = width * .52, boxW = Math.min(340, width * .25), after = width * .95 - boxX - boxW;
  return { narrow: false, root: [width * .37, height * .45], boxX, boxW, midX: boxX + boxW + after * .5, endX: width * .95, top: height * .13, bottom: height * .77 };
}

export const endY = ({ top, bottom }: Layout, end: number) => top + (bottom - top) * end / (ENDS - 1);
/** A choice stands level with the middle of its nine ends, and "not sure" one step below the last. */
export const boxY = (layout: Layout, choice: number) => endY(layout, choice * 9 + 4);
export const unsureY = (layout: Layout) => boxY(layout, 2) + (layout.narrow ? 62 : Math.max(58, (boxY(layout, 1) - boxY(layout, 0)) * .9));

/** Which job sits at an end of the picture for one question: that question's answer picks the group of nine. */
export function jobAt(phrase: number, end: number) {
  const digits = [Math.floor(end / 3) % 3, end % 3];
  digits.splice(phrase, 0, Math.floor(end / 9));
  return digits[0]! * 9 + digits[1]! * 3 + digits[2]!;
}

export function curve([x1, y1]: Point, [x2, y2]: Point, steps = 16): Point[] {
  const pull = (x2 - x1) * .55;
  return Array.from({ length: steps + 1 }, (_, step) => {
    const m = step / steps, n = 1 - m;
    return [n * n * n * x1 + 3 * n * n * m * (x1 + pull) + 3 * n * m * m * (x2 - pull) + m * m * m * x2,
      (n * n * n + 3 * n * n * m) * y1 + (3 * n * m * m + m * m * m) * y2];
  });
}
