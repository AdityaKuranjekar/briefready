import { Wordmark } from "../Wordmark";
import { useRef } from "react";
import type { ReactNode } from "react";
import { hero } from "../copy";
import { still } from "./motion";
import { reveal } from "./timeline";
import { usePaint, useStory } from "./useStory";

/** One colour world. It opens as a circle over the one before it, header and all, so both sides stay readable. */
export function Scene({ index, stop, name, label, centre, links, children }: {
  index: number; stop: number; name: string; label: string;
  /** Where the circle starts, as fractions of the stage. */
  centre?: () => [number, number]; links?: ReactNode; children: ReactNode;
}) {
  const scene = useRef<HTMLElement>(null);
  const from = useRef<[number, number]>([.5, .5]);
  const { goTo } = useStory();

  usePaint((at, _now, stage) => {
    const open = reveal(index, at, still());
    const style = scene.current!.style;
    if (!index || open >= 1) return void (style.clipPath = "none");
    // Read once, as the circle starts, so its edge never wobbles.
    if (open <= 0) from.current = centre?.() ?? [.5, .5];
    const [x, y] = from.current;
    const radius = open ** 1.6 * Math.hypot(Math.max(x, 1 - x) * stage.width, Math.max(y, 1 - y) * stage.height);
    style.clipPath = `circle(${radius}px at ${x * 100}% ${y * 100}%)`;
  });

  function paste() {
    // Focus first: it asks for the story's slower glide, which this quicker one then replaces.
    document.getElementById("message")?.focus({ preventScroll: true });
    goTo(0, 280);
  }

  const extra = index > 0 || undefined;
  return <section ref={scene} className={"h-scene h-" + name} aria-label={label}
    onFocus={(event) => {
      // Tabbing into a part that is not on screen brings it there.
      const part = (event.target as HTMLElement).closest<HTMLElement>("[data-stop]");
      if (event.target.matches(":focus-visible")) goTo(part ? Number(part.dataset.stop) : stop);
    }}>
    <header className="h-bar" aria-hidden={extra}>
      <Wordmark />
      {/* The first screen is the paste box itself, so it needs no way to it. */}
      {extra && <button type="button" className="h-link" tabIndex={-1} onClick={paste}>{hero.paste}</button>}
      {links}
    </header>
    {children}
  </section>;
}
