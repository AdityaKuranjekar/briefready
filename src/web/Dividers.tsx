import { useEffect, useRef } from "react";

const tears = [
  "M0 14 L50 17 74 12 107 19 151 10 189 14 209 8 263 14 299 9 329 15 382 11 435 20 484 12 526 17 589 8 622 13 661 6 723 12 765 8 800 16",
  "M0 10 L39 15 89 7 142 16 167 10 221 19 270 14 316 18 388 8 439 12 476 7 514 14 568 13 610 20 650 13 689 16 734 9 765 14 800 10",
  "M0 15 L29 10 62 15 117 8 162 15 193 12 239 17 290 8 325 16 368 10 410 14 479 8 522 16 559 12 600 17 643 6 695 11 741 8 800 17",
  "M0 9 L47 17 97 12 144 18 176 13 224 16 261 9 297 13 352 7 401 16 449 11 488 18 530 13 584 20 630 12 665 16 705 10 749 15 800 9",
  "M0 16 L48 9 98 12 131 8 176 15 224 10 267 17 301 13 359 19 407 10 449 14 487 8 532 13 566 9 609 18 660 13 700 16 739 11 800 14",
] as const;

export function Tear({ index }: { index: number }) {
  const edge = tears[index % tears.length]!;
  return <svg className="tear" width="800" height="22" viewBox="0 0 800 22" preserveAspectRatio="none" aria-hidden="true">
    <path d={edge} fill="none" stroke="var(--paper-shadow)" strokeWidth="3" />
    <path d={`${edge} V22 H0 Z`} fill="currentColor" />
  </svg>;
}

export function Ribbon() {
  const ribbon = useRef<SVGSVGElement>(null);
  const paper = useRef<SVGPathElement>(null);
  const folds = useRef<SVGPathElement>(null);
  useEffect(() => {
    const element = ribbon.current;
    if (!element) return;
    const media = matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;
    function draw() {
      frame = 0;
      const top = element!.getBoundingClientRect().top;
      const crumple = media.matches ? 0 : 1 - Math.min(1, Math.max(0, (innerHeight - top) / 240));
      paper.current?.setAttribute("d", `M4 ${24 + 18 * crumple} L42 ${24 - 19 * crumple} 78 ${24 + 13 * crumple} 126 ${24 - 10 * crumple} 200 24 H796 V58 H200 L122 ${58 + 9 * crumple} 79 ${58 - 12 * crumple} 37 ${58 + 15 * crumple} 4 ${58 - 5 * crumple} Z`);
      folds.current?.setAttribute("opacity", String(.8 * crumple));
    }
    function update() {
      if (!frame) frame = requestAnimationFrame(draw);
    }
    draw();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    media.addEventListener("change", update);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
      media.removeEventListener("change", update);
    };
  }, []);
  return <svg className="ribbon" ref={ribbon} width="800" height="82" viewBox="0 0 800 82" preserveAspectRatio="none" aria-hidden="true">
    <path ref={paper} d="M4 24 H796 V58 H4 Z" fill="#fffaf1" stroke="var(--paper-shadow)" />
    <path ref={folds} d="M42 7 L53 44 79 48 76 34 126 16 114 41 122 65 M53 44 L37 70" fill="none" stroke="#a58e74" opacity="0" />
  </svg>;
}
