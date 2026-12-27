import { describe, expect, it } from "vitest";
import { briefText, checklistText, replyText } from "../reply";
import { extractMessage } from "./extract";
import { MESSAGE_LIMIT, initialState, reducer, replyNeedsReview, restoreDraft } from "./state";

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
    expect(open.notice).toContain("nothing moved");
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
