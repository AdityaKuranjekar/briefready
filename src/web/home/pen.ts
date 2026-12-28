import type { Point } from "./tree";

/** The lines and dots of the night graph. The home page and the question screen draw with the same two. */
export function pen(cx: CanvasRenderingContext2D, colour: string, strength = 1) {
  return {
    line(points: Point[], alpha: number, grown: number, tint = colour) {
      if (grown <= 0) return;
      cx.globalAlpha = alpha * strength;
      cx.strokeStyle = tint;
      cx.lineWidth = 1.6;
      cx.beginPath();
      const last = Math.ceil((points.length - 1) * grown);
      for (let i = 0; i <= last; i++) i ? cx.lineTo(points[i]![0], points[i]![1]) : cx.moveTo(points[i]![0], points[i]![1]);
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
