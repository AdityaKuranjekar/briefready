import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "./App";
import { initialState, reducer, restoreDraft } from "./state";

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
    expect(html).toContain("AI read this, and our code checked every quote.");
    expect(html).toMatch(/aria-label="Confirmed points"[\s\S]*<details class="unused"><summary>Not used \(2\)<\/summary>/);
    expect(html).not.toMatch(/<details[^>]*class="unused"[^>]*\bopen\b/);
    expect(html).toContain("Hotel booking");
    expect(html).toContain("book a hotel");
    expect(html).toContain("These words aren’t in their message");
    expect(html).toContain("They said no to this");
  });

  it("omits the empty disclosure and warns about stale edits without disabling Copy", () => {
    const opened = reducer(reducer(initialState(), { type: "message", value: message }), {
      type: "read", source: message, points: [], mode: "rules", reason: "AI took too long",
    });
    const edited = reducer(opened, { type: "reply", value: "I can do it for 15,000." });
    const changed = reducer(edited, { type: "add", itemType: "other", title: "Contact form" });
    // The reply page, past the questions.
    const html = renderDraft({ ...changed.draft, step: undefined });
    expect(html).not.toContain('class="unused"');
    expect(html).toContain("AI is busy. We used our own rules.");
    expect(html).toContain("Your brief changed after you edited this reply.");
    expect(html).toContain("Check before you send: 15,000 is not in their message or answers.");
    expect(html).toContain("Use the suggested reply");
    expect(html).toMatch(/<button(?![^>]*disabled)[^>]*class="button primary copy"[^>]*>.*?<span>Copy reply<\/span>/);
    expect(renderDraft({ ...reducer(changed, { type: "reply", value: null }).draft, step: undefined })).not.toContain("Check before you send");
  });
});

describe("their follow-up", () => {
  const read = reducer(reducer(initialState(), { type: "message", value: message }), {
    type: "read", source: message, points: [], mode: "rules",
  });
  const source = message + "\n\nWe need it by 20 January.";
  const followed = reducer(read, { type: "followup", source, points: [], mode: "rules" });

  it("adds to the message and Undo returns to before", () => {
    expect(followed.draft.message).toBe(source);
    expect(reducer(followed, { type: "undo" }).draft).toEqual(read.draft);
  });
  it("steps back through later edits first, also after a reload", () => {
    const edited = reducer(followed, { type: "add", itemType: "other", title: "Contact form" });
    const restored = restoreDraft(JSON.stringify(edited.draft));
    const once = reducer(restored, { type: "undo" });
    expect(once.draft.message).toBe(source);
    expect(reducer(once, { type: "undo" }).draft.message).toBe(message);
  });
  it("refuses text that does not extend the message", () => {
    expect(reducer(read, { type: "followup", source: "Something else", points: [] })).toBe(read);
  });
});

describe("a message that asks for no work", () => {
  it("says so and offers no reply", () => {
    const html = renderDraft({ message: "https://example.com/a-link-and-nothing-else", points: [], edits: [], reply: null, mode: "rules" });
    expect(html).toContain("There’s no request for work in this message.");
    expect(html).not.toContain("Copy reply");
  });
});

describe("a message with nothing to price", () => {
  it.each([
    ["too-vague", "unspecified-work", "They haven’t said what the work is."],
    ["abusive", "abuse", "There’s no work to price in this one."],
    ["not-a-request", "no-client-request", "There’s no request for work in this message."],
  ])("shows one calm screen for %s and never a brief", (kind, reason, title) => {
    const source = "Please sort out that matter from before.";
    const html = renderDraft({ message: source, points: [], details: { reading: { kind, reason } }, edits: [], reply: null });
    expect(html).toContain(title);
    expect(html).toContain(source);
    expect(html).not.toContain("Copy reply");
    expect(html).not.toContain("Project brief");
  });
});

describe("what the result page offers", () => {
  it("shows one pair of wishes that pull apart, with both quotes", () => {
    const source = "Keep it simple. We need login, payments, cart, booking, chat and a blog on our website.";
    const html = renderDraft({ message: source, points: [], edits: [], reply: null, mode: "rules" });
    expect(html).toContain("These two pull in different directions");
    expect(html).toContain("“Keep it simple”");
  });
});
