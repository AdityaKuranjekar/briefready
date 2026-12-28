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
    expect(checklistText(after)).not.toMatch(/\[ \].*(?:ASAP|February)/u);
    expect(checklistText(after)).toContain("Date, to agree with the price\n- ASAP: 15 February");
    expect(replyText(after)).toContain("by 15 February");
  });
});

describe("a wanted thing is not rejected or lost", () => {
  test.each([["No online payments. Actually, add online payments.", "online payments"], ["No UPI. Actually add UPI.", "UPI"]])("the later word wins: %s", (source, words) => {
    const payments = item(source, "payments")!;
    expect(payments.place).toBe("clear");
    expect(payments.evidence[0]!.start).toBe(source.lastIndexOf(words));
  });

  test.each(["No blog. Our old blog was useless.", "Add UPI. No UPI.", "No UPI. We had UPI before."])("still refused: %s", (source) => {
    const word = source.includes("blog") ? "blog" : "UPI";
    const brief = buildBrief(source, [{ type: "other", title: word, quote: word, settles: [] }]);
    expect(brief.items.filter(({ type, place }) => type === "other" && place === "clear")).toEqual([]);
  });

  test("a second piece of work in the same sentence is kept", () => {
    expect(item("Build a website with a mortgage calculator.", "other")).toMatchObject({ title: "Mortgage calculator", place: "waiting" });
  });
});

describe("no needless question", () => {
  test.each([["Need two Instagram posts.", "social", "social.count"], ["Please design a logo for print.", "logo", "logo.use"],
    ["Bas ek page chahiye.", "pages", "pages.list"], ["Photos main bhej dunga.", "content", "content.who"],
    ["Booking auto ho jaye.", "booking", "booking.how"], ["App Android aur iOS dono pe chale.", "app", "app.platform"]])("%s", (source, type, id) => {
    expect(item(source, type)!.openDecisions).not.toContain(id);
  });

  test("a payment put off for now is not asked about", () => {
    expect(item("Payment abhi rehne do.", "payments")).toBeUndefined();
    expect(item("Logo wahi rehne do.", "logo")).toBeDefined();
    expect(item("We need UPI payment. Payment abhi rehne do.", "payments")?.place).not.toBe("clear");
  });
});
