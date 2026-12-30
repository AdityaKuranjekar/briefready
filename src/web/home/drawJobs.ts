import { branchFits, type Picks } from "./graph";
import { along, pen } from "./pen";
import { clamp, mix, smooth } from "./timeline";
import { boxY, curve, endY, jobAt, unsureY, type Layout, type Point } from "./tree";

export const COLOURS = ["#7cf5c4", "#ffb03a", "#ff6fa8"];
const CREAM = "#fff6f0";

export interface JobsFrame {
  layout: Layout; picks: Picks; hover: number; now: number; calm: boolean;
  /** The answers before the latest one, and how far the change to the new ones has gone. */
  before: Picks; since: number;
  /** The picture of one question: which, how much it has grown in, how strongly it shows. */
  phrase: number; grow: number; alpha: number;
  /** How far each choice's branch leans towards the pointer, in px. */
  bend?: readonly number[];
}

export function drawJobs(cx: CanvasRenderingContext2D, frame: JobsFrame) {
  const { layout, picks, hover, phrase } = frame;
  const colour = COLOURS[phrase]!;
  const { root, boxX, boxW, midX, endX } = layout;
  const { line, dot } = pen(cx, colour, frame.alpha);

  cx.lineCap = cx.lineJoin = "round";
  const lit = (ends: number[]) => {
    const strength = (answers: Picks) => ends.some((end) => branchFits(jobAt(phrase, end), answers)) ? .85 : .12;
    return mix(strength(frame.before), strength(picks), frame.since);
  };
  const reveal = (from: number, to: number) => smooth(frame.grow, from, to);
  for (let choice = 0; choice < 3; choice++) {
    const y = boxY(layout, choice), first = choice * 9;
    const ends = Array.from({ length: 9 }, (_, i) => first + i);
    const boost = hover === choice ? .15 : hover >= 0 && hover < 3 ? -.3 : 0;
    const shade = (some: number[]) => clamp(lit(some) * (1 + boost), 0, 1);
    const lean = frame.bend?.[choice] ?? 0;
    const branch = curve(root, [boxX, y]).map(([px, py], i, all): Point => [px, py + lean * Math.sin(Math.PI * i / (all.length - 1))]);
    line(branch, shade(ends), reveal(0, .4));
    for (let third = 0; third < 3; third++) {
      const three = ends.slice(third * 3, third * 3 + 3);
      const mid: Point = [midX, endY(layout, first + third * 3 + 1)];
      line(curve([boxX + boxW, y], mid), shade(three), reveal(.35, .7));
      for (const end of three) {
        const tip: Point = [endX, endY(layout, end)];
        const points = curve(mid, tip, 16);
        line(points, shade([end]), reveal(.65, 1));
        dot(tip, 2.4 * smooth(frame.grow, .9, 1), shade([end]));
        if (!frame.calm && frame.grow >= 1 && end % 3 === 0 && shade([end]) > .5) {
          const way = (frame.now / 2600 + end * .137) % 1;
          dot(along(points, way * (points.length - 1)), 1.8, .8 * smooth(way, 0, .15) * (1 - smooth(way, .85, 1)), "#fff");
        }
      }
    }
  }
  dot(root, 6, 1, CREAM);
  cx.setLineDash([3, 7]);
  line(curve(root, [boxX, unsureY(layout)]), .65 * smooth(frame.grow, .2, .6), 1, CREAM);
  cx.setLineDash([]);
  cx.globalAlpha = 1;
}
