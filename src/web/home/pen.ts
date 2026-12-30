import type { Point } from "./tree";

/** The place at a fractional index along a line: 2.5 is half way from its third point to its fourth. */
export function along(points: readonly Point[], at: number): Point {
  const low = Math.min(points.length - 1, Math.floor(at)), high = Math.min(points.length - 1, low + 1), part = at - low;
  const a = points[low]!, b = points[high]!;
  return [a[0] + (b[0] - a[0]) * part, a[1] + (b[1] - a[1]) * part];
}

/** The lines and dots of the night graph. The home page and the question screen draw with the same two. */
export function pen(cx: CanvasRenderingContext2D, colour: string, strength = 1) {
  return {
    line(points: Point[], alpha: number, grown: number, tint = colour) {
      if (grown <= 0) return;
      cx.globalAlpha = alpha * strength;
      cx.strokeStyle = tint;
      cx.lineWidth = 1.6;
      cx.beginPath();
      const reach = (points.length - 1) * Math.min(1, grown);
      points.slice(0, Math.floor(reach) + 1).forEach(([x, y], i) => { i ? cx.lineTo(x, y) : cx.moveTo(x, y); });
      // The tip sits between two points, so a line grows evenly and never in steps.
      cx.lineTo(...along(points, reach));
      cx.stroke();
    },
    dot([x, y]: Point, radius: number, alpha: number, tint = colour) {
      cx.globalAlpha = alpha * strength;
      cx.fillStyle = tint;
      cx.beginPath();
      cx.arc(x, y, radius, 0, 7);
      cx.fill();
    },
  };
}
