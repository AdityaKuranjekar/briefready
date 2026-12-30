import { useEffect, useRef, useState } from "react";
import { lines, reply } from "./example";
import { Bubble } from "./Proof";

const steps = [
  { label: "confirmed", title: "It keeps what they really said", text: "Every confirmed line carries the client’s own words. If the words aren’t in the message, the line isn’t in the brief." },
  { label: "unclear", title: "It stops at the vague words", text: "“Simple”, “modern” and “ASAP” sound clear until you price them. Each one becomes a question." },
  { label: "missing", title: "It spots what nobody mentioned", text: "Some things are never in the message, like who says yes at the end. Better to ask now than in week three." },
] as const;

/** The page scrolls normally. The message stays beside the steps and picks up its marks as each step arrives. */
export function Watch() {
  const list = useRef<HTMLOListElement>(null);
  const [at, setAt] = useState(0);
  useEffect(() => {
    const seen = new IntersectionObserver((entries) => {
      for (const entry of entries) if (entry.isIntersecting) setAt(Number((entry.target as HTMLElement).dataset.step));
    }, { rootMargin: "-45% 0px -45% 0px" });
    for (const step of list.current!.children) seen.observe(step);
    return () => seen.disconnect();
  }, []);
  const shown = (id: string) => {
    const label = lines.find((line) => line.id === id)!.label;
    return label === "confirmed" || at >= 1;
  };
  return <section className="l-part l-watch" id="how" aria-labelledby="watch">
    <h2 id="watch">Watch a message become a brief</h2>
    <div className="l-two">
      <div className="l-stick"><Bubble shown={shown} /></div>
      <ol ref={list}>
        {steps.map((step, i) => <li key={step.label} data-step={i}>
          <h3>{step.title}</h3><p>{step.text}</p>
          <ul>{lines.filter((line) => line.label === step.label).map((line) => <li key={line.id}>
            <span className="l-dot" data-label={line.label} /><b>{line.title}</b>{line.ask && <small>{line.ask}</small>}
          </li>)}</ul>
        </li>)}
        <li data-step={3}>
          <h3>It writes the reply</h3><p>Three questions, the ones that change the price most. Copy it, or send it as a link.</p>
          <blockquote className="l-reply">{reply}</blockquote>
        </li>
      </ol>
    </div>
  </section>;
}
