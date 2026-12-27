import { describe, expect, test } from "vitest";
import { extractWithRules } from "../extract/rules";
import { restoreDraft } from "../web/state";
import { checklistText, replyText } from "../reply";
import { answerDecision, buildBrief } from "./buildBrief";

const read = (source: string) => buildBrief(source, extractWithRules(source));

describe("one answer, one item", () => {
  const source = "Need a contact form and registration form.";
  const places = (brief: ReturnType<typeof read>) => brief.items.filter(({ type }) => type === "form").map(({ place }) => place);

  test("an answer about one form leaves the other open and still asked", () => {
    const after = answerDecision(read(source), "form.fields", "Name and phone, by email");
    expect(places(after)).toEqual(["clear", "waiting"]);
    expect([...after.questions, ...after.laterQuestions].map(({ id }) => id)).toContain("form.fields");
  });

  test("an old saved draft opens, and the second form can then be answered", () => {
    const answer = { type: "answer", id: "form.fields", value: "Name and phone, by email" };
    const open = (edits: unknown[]) => restoreDraft(JSON.stringify({ message: source, points: extractWithRules(source), edits, reply: null }));
    expect(places(open([answer]).brief!)).toEqual(["clear", "waiting"]);
    // Nothing was "too open": the question is simply about the next form now.
    expect(open([answer]).answers["form.fields"]).toBeUndefined();
    expect(places(open([answer, answer]).brief!)).toEqual(["clear", "clear"]);
  });
});

const item = (source: string, type: string, brief = read(source)) => brief.items.find((entry) => entry.type === type);

describe("never wrongly clear", () => {
  const model = (source: string, quote: string) => buildBrief(source,
    [{ type: "ordering", title: "Online orders", quote: "online orders", settles: [{ decisionId: "ordering.how", quote }] }]);

  test.each([["Need online orders. Send photos on WhatsApp.", "Send photos on WhatsApp", "waiting"],
    ["Need online orders. Customers send the order on WhatsApp.", "on WhatsApp", "clear"]])("a channel needs the work it is for: %s", (source, quote, place) => {
    expect(model(source, quote).items[0]!.place).toBe(place);
  });

  test.each(["We'll send photos. Need website content.", "We'll send photos. Need content."])("photos do not answer who writes: %s", (source) => {
    expect(item(source, "content")!.place).toBe("waiting");
  });

  test.each(["We'll send the photos and the menu text. Need website content.", "We'll send the content. Need photos.", "We'll send photos. Photos are ready."])("still settled: %s", (source) => {
    expect(item(source, "content")!.place).toBe("clear");
  });

  test.each([["Need a one-page site unless funding falls through.", "pages"], ["UPI hata do.", "payments"],
    ["We need UPI. UPI hata do.", "payments"], ["Website by 31 February.", "deadline"],
    ["Our event is by 15 March. Need a website.", "deadline"], ["Need 3 Instagram posts per week.", "social"]])("%s", (source, type) => {
    expect(item(source, type)?.place).not.toBe("clear");
  });

  test.each(["Website by 29 February.", "We need the website by 15 March."])("a real date stays clear: %s", (source) => {
    expect(item(source, "deadline")!.place).toBe("clear");
  });

  test("a repeat with a stated duration is counted", () => {
    expect(item("Need 3 Instagram posts per week for 4 weeks.", "social")!.place).toBe("clear");
  });

  test("an answered date is never a box to tick", () => {
    const after = answerDecision(read("Need a website ASAP."), "deadline.date", "15 February");
    expect(checklistText(after)).not.toContain("[ ]");
    expect(checklistText(after)).toContain("Date, to agree with the price\n- ASAP: 15 February");
    expect(replyText(after)).toContain("by 15 February");
  });
});
