import { useState, type ReactNode } from "react";
import "./guide.css";

const GROUPS = [
  { title: "Before you price", parts: [
    ["ready", "Can I price this?", "See what still blocks a fair price."],
    ["readers", "Read it four ways", "See how one vague phrase can mean different work."],
    ["estimate", "Work out your price", "Turn the points into a price with your own rates."],
  ] },
  { title: "Talk to the client", parts: [
    ["client", "Send it to your client", "Share a link where they answer and sign off."],
    ["connect", "Make it a task", "Send the brief to the tool you work in."],
  ] },
  { title: "Hand it over", parts: [
    ["agreement", "Write the agreement", "Put the work, price and dates on one page."],
    ["takeOut", "Send or save a copy", "Copy, download or pass the brief to your team."],
  ] },
] as const;

export type FinishSlot = (typeof GROUPS)[number]["parts"][number][0];

/** Opens one section and takes the person to it. */
export function openFinish(slot: FinishSlot) {
  const button = document.getElementById("finish-" + slot);
  if (!button) return;
  if (button.getAttribute("aria-expanded") === "false") button.click();
  button.focus({ preventScroll: true });
  button.scrollIntoView({ block: "start" });
}

/** Everything after the brief, by when it is needed. A slot that is not given is left out. */
export function Finish(slots: Partial<Record<FinishSlot, ReactNode>>) {
  // A part is built when first opened, then kept, so closing it loses nothing typed.
  const [open, setOpen] = useState<Partial<Record<FinishSlot, boolean>>>({});
  return <div className="guide-finish">
    {GROUPS.map((group) => {
      const parts = group.parts.filter(([slot]) => Boolean(slots[slot]));
      return parts.length > 0 && <section key={group.title} aria-label={group.title}>
        <h2>{group.title}</h2>
        {parts.map(([slot, label, hint]) => <div key={slot} className="guide-part">
          <button type="button" id={"finish-" + slot} aria-expanded={Boolean(open[slot])} aria-controls={"finish-panel-" + slot}
            aria-describedby={"finish-hint-" + slot} onClick={() => setOpen({ ...open, [slot]: !open[slot] })}>
            <span>{label}</span>
            <span aria-hidden="true">{open[slot] ? "Close" : "Open"}</span>
          </button>
          <p id={"finish-hint-" + slot}>{hint}</p>
          <div id={"finish-panel-" + slot} className="guide-panel" hidden={!open[slot]}>{slot in open && slots[slot]}</div>
        </div>)}
      </section>;
    })}
  </div>;
}
