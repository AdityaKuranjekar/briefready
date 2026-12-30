import type { FinishSlot } from "./Finish";

/** Opens one section and takes the person to it. */
export function openFinish(slot: FinishSlot) {
  const button = document.getElementById("finish-" + slot);
  if (!button) return;
  if (button.getAttribute("aria-expanded") === "false") button.click();
  button.focus({ preventScroll: true });
  button.scrollIntoView({ block: "start" });
}
