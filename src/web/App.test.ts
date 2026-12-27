import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "./App";
import { initialState, reducer } from "./state";

const message = "We need home and menu pages. No online payment.";
const points = [
  { type: "pages", title: "Home and menu pages", quote: "home and menu pages",
    settles: [{ decisionId: "pages.list", quote: "home and menu pages" }] },
  { type: "payments", title: "Online payment", quote: "online payment", settles: [] },
  { type: "booking", title: "Hotel booking", quote: "book a hotel", settles: [] },
];

function renderDraft(draft: object) {
  vi.stubGlobal("localStorage", { getItem: () => JSON.stringify(draft) });
  return renderToStaticMarkup(createElement(App));
}

afterEach(() => vi.unstubAllGlobals());

describe("reading and reply notices", () => {
  it("shows refused points after clear work in a closed disclosure", () => {
    const html = renderDraft({ message, points, edits: [], reply: null, mode: "ai" });
    expect(html).toContain("Read by AI. Our code checked every quote.");
    expect(html).toMatch(/Clear points[\s\S]*<details class="unused"><summary>Not used \(2\)<\/summary>/);
    expect(html).not.toMatch(/<details[^>]*class="unused"[^>]*\bopen\b/);
    expect(html).toContain("Hotel booking");
    expect(html).toContain("book a hotel");
    expect(html).toContain("These words are not in their message");
    expect(html).toContain("They said no to this");
  });

  it("omits the empty disclosure and warns about stale edits without disabling Copy", () => {
    const opened = reducer(reducer(initialState(), { type: "message", value: message }), {
      type: "read", source: message, points: [], mode: "rules", reason: "AI took too long",
    });
    const edited = reducer(opened, { type: "reply", value: "I can do it for 15,000." });
    const changed = reducer(edited, { type: "add", itemType: "other", title: "Contact form" });
    const html = renderDraft(changed.draft);
    expect(html).not.toContain('class="unused"');
    expect(html).toContain("Read by our own rules, because AI took too long.");
    expect(html).toContain("Your brief changed after you edited this reply.");
    expect(html).toContain("Check before you send: 15,000 is not in their message or answers.");
    expect(html).toContain("Use the suggested reply");
    expect(html).toMatch(/<button(?![^>]*disabled)[^>]*aria-label="Copy reply"[^>]*>Copy<\/button>/);
    expect(renderDraft(reducer(changed, { type: "reply", value: null }).draft)).not.toContain("Check before you send");
  });
});
