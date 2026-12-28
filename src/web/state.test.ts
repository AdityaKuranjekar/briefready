import { describe, expect, it } from "vitest";
import { briefText, checklistText, replyText } from "../reply";
import { extractMessage } from "./extract";
import { extractWithRules } from "../extract/rules";
import { MESSAGE_LIMIT, asksFor, choiceFor, composedReply, dayWords, initialState, meaningsLeft, reducer, replyNeedsReview, restoreDraft, toggleLine, waysFor, withTicks } from "./state";

async function draftWithItems() {
  const source = "We need a home, menu and contact page, plus online orders.";
  const points = (await extractMessage(source)).points;
  return reducer(reducer(initialState(), { type: "message", value: source }), { type: "read", source, points });
}

describe("BriefReady state", () => {
  it("moves an item across the line when it is answered, and back on undo", async () => {
    const state = await draftWithItems();
    const answered = reducer(state, { type: "answer", id: "ordering.how", value: "Order form" });
    expect(answered.answers["ordering.how"]).toBe("Order form");
    expect(answered.brief?.items.find(({ type }) => type === "ordering")?.place).toBe("clear");
    expect(answered.notice).toContain("Now clear");
    const undone = reducer(answered, { type: "undo" });
    expect(undone.answers).toEqual({});
    expect(undone.brief).toEqual(state.brief);
    expect(restoreDraft(JSON.stringify(answered.draft)).brief).toEqual(answered.brief);
  });

  it("never records the user's own suggestion as the client's answer", async () => {
    const state = await draftWithItems();
    const suggested = reducer(state, { type: "answer", id: "ordering.how", value: "Message on WhatsApp", mine: true });
    const ordering = (from: typeof state) => from.brief!.items.find(({ type }) => type === "ordering")!;
    expect(ordering(suggested).place).toBe("waiting");
    expect(ordering(suggested).answers).toBeUndefined();
    expect(suggested.answers).toEqual({});
    expect(replyText(suggested.brief!)).toContain("My suggestion: a message on WhatsApp. Does that work for you?");
    expect(briefText(suggested.brief!)).toContain("Your suggestion, not agreed yet: Message on WhatsApp");
    expect(briefText(suggested.brief!)).not.toContain("Client's answer");
    expect(checklistText(suggested.brief!)).not.toContain("WhatsApp");
    expect(restoreDraft(JSON.stringify(suggested.draft)).brief).toEqual(suggested.brief);

    const agreed = reducer(suggested, { type: "answer", id: "ordering.how", value: "Message on WhatsApp" });
    expect(ordering(agreed).place).toBe("clear");
    expect(agreed.brief!.suggestions).toBeUndefined();
    expect(briefText(agreed.brief!)).toContain("Client's answer: Message on WhatsApp");
    const unsure = reducer(suggested, { type: "answer", id: "ordering.how", value: null });
    expect(unsure.brief!.suggestions).toBeUndefined();
    expect(reducer(suggested, { type: "undo" }).brief).toEqual(state.brief);
  });

  it("keeps an unsure or open-ended answer waiting", async () => {
    const state = await draftWithItems();
    const open = reducer(state, { type: "answer", id: "ordering.how", value: "you decide" });
    expect(open.brief).toEqual(state.brief);
    expect(open.notice).toContain("doesn’t settle it yet");
    const unsure = reducer(open, { type: "answer", id: "ordering.how", value: null });
    expect(unsure.answers["ordering.how"]).toBeNull();
    expect(unsure.brief?.items.find(({ type }) => type === "ordering")?.place).toBe("waiting");
    expect(reducer(unsure, { type: "undo" }).answers).toEqual(open.answers);
  });

  it("renames and removes an item, then undoes the removal", async () => {
    const state = await draftWithItems();
    const item = state.brief!.items.find(({ type }) => type === "pages")!;
    const renamed = reducer(state, { type: "rename", id: item.id, title: "Bakery pages" });
    expect(renamed.brief?.items.find(({ id }) => id === item.id)).toEqual({ ...item, title: "Bakery pages", renamed: true });
    const removed = reducer(renamed, { type: "remove", id: item.id });
    expect(removed.brief?.items.some(({ id }) => id === item.id)).toBe(false);
    expect(reducer(removed, { type: "undo" }).brief).toEqual(renamed.brief);
  });

  it("adds an item and uses engine placement for setting and clearing its condition", async () => {
    const state = await draftWithItems();
    const added = reducer(state, { type: "add", itemType: "other", title: "Email setup" });
    const id = added.brief!.items.at(-1)!.id;
    expect(added.brief?.items.at(-1)).toMatchObject({ title: "Email setup", place: "waiting", origin: "user" });
    const conditioned = reducer(added, { type: "condition", id, condition: "You supply the account" });
    expect(conditioned.brief?.items.at(-1)).toMatchObject({ place: "clear-if", condition: "You supply the account" });
    const unconditioned = reducer(conditioned, { type: "condition", id, condition: "" });
    expect(unconditioned.brief?.items.at(-1)?.place).toBe("waiting");
    expect(unconditioned.brief?.items.at(-1)?.condition).toBeUndefined();
  });

  it("preserves hand edits through changes, undo, and draft restoration", async () => {
    const state = await draftWithItems();
    const handwritten = reducer(state, { type: "reply", value: "Thanks, let's talk." });
    const next = reducer(handwritten, { type: "add", itemType: "other", title: "Email setup" });
    expect(next.draft.reply).toBe(handwritten.draft.reply);
    expect(replyNeedsReview(handwritten)).toBe(false);
    expect(replyNeedsReview(next)).toBe(true);
    expect(replyNeedsReview(restoreDraft(JSON.stringify(next.draft)))).toBe(true);
    expect(replyNeedsReview(reducer(next, { type: "undo" }))).toBe(false);
    expect(replyNeedsReview(reducer(next, { type: "reply", value: "Updated reply" }))).toBe(false);
    expect(reducer(next, { type: "undo" }).draft.reply).toBe(handwritten.draft.reply);
    expect(restoreDraft(JSON.stringify(next.draft))).toMatchObject({ draft: next.draft, brief: next.brief });
    expect(reducer(next, { type: "reply", value: null }).draft.reply).toBeNull();
  });

  it("persists reading mode and reason, and accepts an old draft with a hand-edited reply", () => {
    const source = "Need a logo";
    const start = reducer(initialState(), { type: "message", value: source });
    const read = reducer(start, { type: "read", source, points: [], mode: "rules", reason: "you were offline" });
    expect(restoreDraft(JSON.stringify(read.draft)).draft).toMatchObject({ mode: "rules", reason: "you were offline" });
    const old = restoreDraft(JSON.stringify({ message: source, points: [], edits: [], reply: "Old reply" }));
    expect(old.draft.reply).toBe("Old reply");
    expect(old.draft.mode).toBeUndefined();
    expect(replyNeedsReview(old)).toBe(false);
    expect(replyNeedsReview(reducer(old, { type: "add", itemType: "other", title: "One page" }))).toBe(true);
  });

  it("clears the draft and restores it with undo", async () => {
    const state = await draftWithItems();
    const fresh = reducer(state, { type: "new" });
    expect(fresh.draft).toEqual(initialState().draft);
    expect(fresh.brief).toBeNull();
    expect(reducer(fresh, { type: "undo" }).draft).toEqual(state.draft);
  });

  it.each(["{", "[]", '{"message":8}', '{"message":"hi","points":[{}],"edits":[],"reply":null}',
    '{"message":"hi","points":[],"edits":[{"type":"condition","id":"item"}],"reply":null}'])(
    "recovers from a corrupt draft %s", (raw) => expect(restoreDraft(raw)).toEqual(initialState()),
  );

  it("keeps overlong text intact and rejects reading it", () => {
    const value = "😀".repeat(MESSAGE_LIMIT / 2) + "x";
    const state = reducer(initialState(), { type: "message", value });
    expect(state.draft.message).toBe(value);
    expect(reducer(state, { type: "read", source: value, points: [] }).brief).toBeNull();
    const exact = value.slice(0, -1);
    const atLimit = reducer(state, { type: "message", value: exact });
    expect(reducer(atLimit, { type: "read", source: exact, points: [] }).brief).not.toBeNull();
  });
});

describe("the reply the user shapes", () => {
  const source = "We need a modern website for our bakery, with online orders. I need it soon.";
  async function read(details?: Parameters<typeof reducer>[1] extends infer A ? A extends { type: "read"; details?: infer D } ? D : never : never) {
    const points = (await extractMessage(source)).points;
    return reducer(reducer(initialState(), { type: "message", value: source }), { type: "read", source, points, details });
  }
  const reply = (state: Awaited<ReturnType<typeof read>>) => composedReply(state.brief!, state.draft.edits);

  it("is exactly the engine's reply until something is changed", async () => {
    const state = await read();
    const plain = { ...state.brief!, items: state.brief!.items.filter(({ type }) => type !== "style") };
    expect(composedReply(plain, []).text).toBe(replyText(plain));
  });

  it("offers choices for a taste word, the last being not sure", async () => {
    const source = "We need a premium logo.";
    const state = reducer(reducer(initialState(), { type: "message", value: source }),
      { type: "read", source, points: (await extractMessage(source)).points });
    const style = reply(state).questions.find(({ id }) => id === "logo.reference")!;
    expect(style.text).toContain("When you say “premium”, which is closer:");
    expect(style.text).toMatch(/or are you not sure yet\?$/);
  });

  it("leaves a question out, adds an extra one, and Undo and reload keep up", async () => {
    const state = await read();
    const [first] = reply(state).questions;
    const left = reducer(state, { type: "leave", id: first!.id });
    expect(reply(left).text).not.toContain(first!.text);
    expect(reply(left).questions).toHaveLength(reply(state).questions.length - 1);
    const added = reducer(left, { type: "ask", id: "also", question: "Who takes the photos?" });
    expect(reply(added).text).toContain(". Who takes the photos?");
    expect(reply(restoreDraft(JSON.stringify(added.draft)))).toEqual(reply(added));
    expect(reply(reducer(reducer(added, { type: "undo" }), { type: "undo" }))).toEqual(reply(state));
  });

  it("keeps the model's own wording in the draft, and opens a draft saved without it", async () => {
    const wording = "Should customers order by message, form or cart?";
    const state = await read({ questions: [{ decisionId: "ordering.how", question: wording }] });
    expect(reply(state).text).toContain(wording);
    expect(restoreDraft(JSON.stringify(state.draft)).brief).toEqual(state.brief);
    const { details: _, ...old } = state.draft;
    expect(restoreDraft(JSON.stringify(old)).brief).not.toBeNull();
  });

  it("closes what their reply plainly answers and leaves the rest open", async () => {
    const state = await read();
    const followed = source + "\n\n1. A message on WhatsApp.";
    const next = reducer(state, { type: "followup", source: followed, points: state.draft.points!,
      answers: [{ id: "ordering.how", value: "Message on WhatsApp" }] });
    expect(next.brief!.items.find(({ type }) => type === "ordering")?.place).toBe("clear");
    expect(next.brief!.questions.length).toBeGreaterThan(0);
    expect(next.notice).toContain("Message on WhatsApp");
    expect(reducer(next, { type: "undo" }).draft).toEqual(state.draft);
  });
});

describe("the questions between reading and the reply", () => {
  it("starts at the first question, keeps its place over a reload and ends at the reply", async () => {
    const state = await draftWithItems();
    const count = asksFor(state.brief!, []).length;
    expect(count).toBeGreaterThan(0);
    expect(state.draft.step).toBe(0);
    const second = reducer(state, { type: "step", step: 1 });
    expect(restoreDraft(JSON.stringify(second.draft)).draft.step).toBe(count > 1 ? 1 : undefined);
    expect(reducer(second, { type: "step", step: count }).draft.step).toBeUndefined();
    expect(reducer(second, { type: "step", step: undefined }).draft.step).toBeUndefined();
  });

  it("remembers a pick as the freelancer's own, and not sure as neither", async () => {
    const state = await draftWithItems();
    const id = asksFor(state.brief!, [])[0]!.id;
    expect(choiceFor(state.draft.edits, id)).toBeUndefined();
    const picked = reducer(state, { type: "answer", id, value: "an order form", mine: true });
    expect(choiceFor(picked.draft.edits, id)).toBe("an order form");
    expect(picked.answers).toEqual({});
    expect(picked.brief!.items).toEqual(state.brief!.items);
    const unsure = reducer(picked, { type: "answer", id, value: null });
    expect(choiceFor(unsure.draft.edits, id)).toBeNull();
    expect(composedReply(unsure.brief!, unsure.draft.edits).text).not.toContain("My suggestion");
  });

  it("does not ask about a question that was left out of the reply", async () => {
    const state = await draftWithItems();
    const id = asksFor(state.brief!, [])[0]!.id;
    const left = reducer(state, { type: "leave", id });
    expect(asksFor(left.brief!, left.draft.edits).map((question) => question.id)).not.toContain(id);
  });
});

describe("the question screen's date and count", () => {
  const source = "Build a modern website quickly";
  const read = () => {
    const message = reducer(initialState(), { type: "message", value: source });
    return reducer(message, { type: "read", source, points: extractWithRules(source) });
  };

  it("keeps the year of a picked date", () => {
    expect(dayWords("2027-02-15")).toBe("15 February 2027");
  });

  it("counts an open free-text or date question as more than one job, and drops it once answered", () => {
    let state = read();
    const asks = asksFor(state.brief!, []);
    const before = meaningsLeft(state.brief!, []);
    expect(before).toBe(asks.reduce((total, question) => total * waysFor(state.brief!, question), 1));
    for (const question of asks) expect(waysFor(state.brief!, question)).toBeGreaterThan(1);
    const date = asks.find((question) => question.id.startsWith("deadline"))!;
    expect(waysFor(state.brief!, date)).toBe(3);
    state = reducer(state, { type: "answer", id: date.id, value: "ready by 15 February 2027", mine: true });
    expect(meaningsLeft(state.brief!, state.draft.edits)).toBe(before / 3);
  });
});

describe("ticking the checklist", () => {
  it("ticks and unticks a line without freezing the text", () => {
    const text = "[ ] Pages\n[ ] Photos";
    expect(withTicks(text, ["Photos"])).toBe("[ ] Pages\n[x] Photos");
    expect(toggleLine("[x] Pages\n[ ] Photos", 0)).toBe("[ ] Pages\n[ ] Photos");
    expect(toggleLine("[ ] Pages\n[ ] Photos", 1)).toBe("[ ] Pages\n[x] Photos");
  });

  it("keeps ticks through a saved draft", () => {
    const message = reducer(initialState(), { type: "message", value: "We need a logo for our shop, please." });
    const state = reducer(message, { type: "tick", line: "Logo" });
    expect(restoreDraft(JSON.stringify(state.draft)).draft.ticks).toEqual(["Logo"]);
    expect(reducer(state, { type: "tick", line: "Logo" }).draft.ticks).toEqual([]);
  });
});

describe("a guess about a date or an amount", () => {
  it("is never kept as a suggestion, so the question stays open", () => {
    const source = "Build a modern website quickly";
    const message = reducer(initialState(), { type: "message", value: source });
    const state = reducer(message, { type: "read", source, points: extractWithRules(source) });
    const next = reducer(state, { type: "answer", id: "deadline.date", value: "this week", mine: true });
    expect(next.brief!.suggestions?.["deadline.date"]).toBeUndefined();
    expect(next.brief!.questions.map(({ id }) => id)).toContain("deadline.date");
    expect(replyText(next.brief!)).not.toContain("My suggestion");
  });
});

describe("the browser's Back button", () => {
  const source = "Build a modern website quickly";
  const read = () => reducer(reducer(initialState(), { type: "message", value: source }),
    { type: "read", source, points: extractWithRules(source) });

  it("shows home without losing the work, and Forward returns to it, even after a refresh", () => {
    const away = reducer(read(), { type: "visit", to: "home" });
    expect(away.draft.home).toBe(true);
    const restored = restoreDraft(JSON.stringify(away.draft));
    expect(restored.draft.home).toBe(true);
    const back = reducer(restored, { type: "visit", to: undefined });
    expect(back.draft.home).toBeUndefined();
    expect(back.brief).not.toBeNull();
  });

  it("starts a new draft when the message is changed on home, and Undo can return", () => {
    const changed = reducer(reducer(read(), { type: "visit", to: "home" }), { type: "message", value: "A logo" });
    expect(changed.brief).toBeNull();
    expect(changed.draft.message).toBe("A logo");
    expect(reducer(changed, { type: "undo" }).draft.message).toBe(source);
  });
});
