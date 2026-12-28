import { describe, expect, test } from "vitest";
import { extractWithRules } from "../extract/rules";
import { briefText, replyText } from "../reply";
import { answerDecision, buildBrief, editItem, settlesDecision } from "./buildBrief";

const message = "Need a modern website. Home, menu and contact page, plus online orders. We'll send the photos and the menu text. Need it before 15 February.";
const start = () => buildBrief(message, extractWithRules(message));
const place = (brief: ReturnType<typeof start>, type: string) => brief.items.find((item) => item.type === type)?.place;

describe("answers", () => {
  test("an answer moves its item, and a stated date is clear as a wish from the start", () => {
    const before = start();
    expect([place(before, "ordering"), place(before, "deadline")]).toEqual(["waiting", "clear"]);
    const after = answerDecision(before, "ordering.how", "Message on WhatsApp");
    expect([place(after, "ordering"), place(after, "deadline"), place(after, "style")]).toEqual(["clear", "clear", "waiting"]);
    expect(after.questions.map(({ id }) => id)).not.toContain("ordering.how");
    expect(replyText(after)).toContain("I’ve also noted: a message on WhatsApp.");
    expect(place(before, "ordering")).toBe("waiting");
  });

  test("a missing item becomes clear but is shown as an answer, not a quote", () => {
    const source = "Need a website";
    const after = answerDecision(buildBrief(source, extractWithRules(source)), "content.who", "I will send them");
    expect(after.items.find(({ type }) => type === "content")).toMatchObject({ label: "missing", place: "clear", evidence: [] });
    expect(briefText(after)).toContain("Client's answer: I will send them");
    expect(replyText(after)).toContain("you’ll send the text and photos.");
  });

  test("an app needs both of its answers", () => {
    const source = "We need an app";
    const one = answerDecision(buildBrief(source, extractWithRules(source)), "app.platform", "Android");
    expect(place(one, "app")).toBe("waiting");
    expect(place(answerDecision(one, "app.features", "Book a table and cancel it"), "app")).toBe("clear");
  });

  test("changing the type drops the old answer", () => {
    const after = answerDecision(start(), "ordering.how", "Order form");
    const id = after.items.find(({ type }) => type === "ordering")!.id;
    expect(editItem(after, id, { type: "form" }).items.find((item) => item.id === id)).toMatchObject({ place: "waiting" });
  });

  test.each([["ordering.how", ""], ["ordering.how", "..."], ["ordering.how", "you decide"], ["ordering.how", "not sure yet"],
    ["ordering.how", "No"], ["ordering.how", "which is cheaper?"], ["deadline.date", "soon"], ["deadline.date", "as soon as possible"],
    ["deadline.date", "before the wedding"], ["budget.range", "reasonable"], ["style.reference", "modern and clean"], ["unknown.id", "Cart"],
    ["pages.list", "any"], ["content.who", "pata nahi"]])("%s stays open for %j", (id, text) => {
    expect(settlesDecision(id, text)).toBe(false);
    const brief = start();
    expect(answerDecision(brief, id, text)).toBe(brief);
  });

  test.each([["ordering.how", "By phone"], ["deadline.date", "15 February"], ["budget.range", "around 20k"], ["style.reference", "amul.com"],
    ["logo.exists", "No, please design one"], ["approval.who", "My wife"], ["pages.list", "Home and gallery"]])("%s is settled by %j", (id, text) => {
    expect(settlesDecision(id, text)).toBe(true);
  });
});

test.each(["Make it easy", "The usual way", "Whatever is best", "Same as last time"])("a wish is not a choice: %s", (answer) => {
  const brief = buildBrief("Online orders please", extractWithRules("Online orders please"));
  expect(answerDecision(brief, "ordering.how", answer)).toBe(brief);
});
test("a real choice still settles it, even with a wish beside it", () => {
  const brief = buildBrief("Online orders please", extractWithRules("Online orders please"));
  expect(answerDecision(brief, "ordering.how", "WhatsApp, the usual way")).not.toBe(brief);
});
