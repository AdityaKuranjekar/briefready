import { buildBrief } from "./engine/buildBrief";
import { extractWithRules } from "./extract/rules";
import { describe, expect, it } from "vitest";
import type { Brief, ExtractedPoint, Item, Question } from "./engine/types";
import { briefMarkdown, briefText, checklistMarkdown, checklistText, replyMarkdown, replyText, unsupportedFacts } from "./reply";

const source = "Home and menu pages. Take orders online.";
const item = (overrides: Partial<Item> = {}): Item => ({
  id: "pages",
  type: "pages",
  title: "Home and menu pages",
  label: "confirmed",
  place: "clear",
  origin: "client",
  evidence: [{ start: 0, end: 20, quote: source.slice(0, 20) }],
  vagueWords: [],
  openDecisions: [],
  reason: "The pages are named.",
  ...overrides,
});
const question = (id = "ordering.how", options = ["WhatsApp", "Order form"]): Question => ({
  id,
  type: "ordering",
  question: "How should customers order?",
  ask: "How should your customers order?",
  why: "The channel determines the work.",
  options,
  rework: 3,
  itemIds: ["ordering"],
});
const fixture = (): Brief => ({
  source,
  items: [
    item(),
    item({
      id: "content", type: "content", title: "Photo placement", label: "unclear", place: "clear-if",
      origin: "user", evidence: [], condition: "client-supplied photos only",
    }),
    item({
      id: "ordering", type: "ordering", title: "Online orders", label: "unclear", place: "waiting",
      evidence: [{ start: 21, end: source.length, quote: source.slice(21) }],
      openDecisions: ["ordering.how"],
    }),
    item({
      id: "deadline", type: "deadline", title: "Delivery date", label: "missing", place: "waiting",
      evidence: [], openDecisions: ["deadline.date"],
    }),
  ],
  questions: [question()],
  laterQuestions: [{ ...question("deadline.date", []), question: "What date do you need it by?" }],
  unused: [],
  rejected: [],
});

describe("reply formats", () => {
  it("thanks the client and describes what is included and pending", () => {
    const reply = replyText(fixture());
    expect(reply).toMatch(/^Thanks/);
    expect(reply).toContain("Here’s what I’ve understood so far:\n- Home and menu pages");
    expect(reply).toContain(", if client-supplied photos only. Anything else is quoted separately.");
    expect(reply).toContain("1. How should your customers order?");
    expect(reply).not.toContain("also need to settle");
    expect(reply).not.toContain("What date do you need it by?");
  });

  it("limits questions to three and omits empty option brackets", () => {
    const brief = fixture();
    brief.questions = [question("one", []), question("two"), question("three"), question("four")];
    const reply = replyText(brief);
    expect(reply).toMatch(/1\. How should your customers order\?\n/);
    expect(reply).toMatch(/3\. How should your customers order\?/);
    expect(reply).not.toMatch(/4\. /);
  });

  it("keeps the same title out of pending when it is already included", () => {
    const brief = fixture();
    brief.items.push(item({ id: "duplicate", title: "home and menu pages", place: "waiting" }));
    expect(replyText(brief).match(/home and menu pages/gi)).toHaveLength(1);
  });

  it("compares duplicate work using the titles the client sees", () => {
    const brief = fixture();
    brief.items[0]!.title = "We handle orders";
    brief.items.find(({ id }) => id === "ordering")!.title = "You handle orders";
    expect(replyText(brief)).toContain("- You handle orders");
    expect(replyText(brief)).not.toContain("settle you handle orders");
    expect(replyText(brief)).toContain("How should your customers order?");
  });

  it("groups the brief and includes the evidence, conditions and decision questions", () => {
    const output = briefText(fixture());
    expect(output).toContain("Confirmed\n- Home and menu pages\n  - “Home and menu pages.”");
    expect(output).toContain("Unclear\n- Photo placement (Added by you)");
    expect(output).toContain("Your condition: client-supplied photos only");
    expect(output).toContain("“Take orders online.”");
    expect(output).toContain("To be confirmed: How should customers order?");
    expect(output).toContain("Missing\n- Delivery date");
    expect(output).toContain("To be confirmed: What date do you need it by?");
  });

  it("preserves every evidence quote and flags an open decision without a question", () => {
    const brief = fixture();
    brief.items = [item({
      label: "unclear", place: "waiting",
      evidence: [{ start: 0, end: 4, quote: "Home" }, { start: 9, end: 13, quote: "menu" }],
      openDecisions: ["pages.list"],
    })];
    expect(briefText(brief)).toContain("“Home”\n  - “menu”\n  - To be confirmed: pages.list");
  });

  it("puts waiting work after the checklist without giving it checkboxes", () => {
    expect(checklistText(fixture())).toBe([
      "[ ] Home and menu pages",
      "[ ] Photo placement, if client-supplied photos only. Anything else is quoted separately.",
      "",
      "Not started until answered",
      "- Online orders",
      "- Delivery date",
    ].join("\n"));
  });

  it("renders headings, lists and interactive Markdown task syntax", () => {
    const brief = fixture();
    expect(replyMarkdown(brief)).toContain("Here’s what I’ve understood so far:\n- Home and menu pages");
    expect(briefMarkdown(brief)).toContain("## Missing\n- Delivery date");
    expect(checklistMarkdown(brief)).toContain("- [ ] Home and menu pages");
    expect(checklistMarkdown(brief)).toContain("## Not started until answered\n- Online orders");
  });

  it("keeps markup in titles and evidence literal in Markdown", () => {
    const brief = fixture();
    brief.items = [item({
      title: "[Client](https://example.com)",
      evidence: [{ start: 0, end: 3, quote: "*x*" }],
    })];
    expect(replyMarkdown(brief)).toContain("\\[Client\\]\\(");
    expect(briefMarkdown(brief)).toContain("“\\*x\\*”");
    expect(replyText(brief)).toContain("[Client](https://example.com)");
  });

  it("keeps a conditional item out of Confirmed even if its label is stale", () => {
    const brief = fixture();
    brief.items = [item({ place: "clear-if", condition: "two pages" })];
    expect(briefText(brief)).toContain("Confirmed\nNone.");
    expect(briefText(brief)).toContain("Unclear\n- Home and menu pages");
  });

  it("treats a clear-if item with a blank condition as pending", () => {
    const brief = fixture();
    brief.items = [item({ place: "clear-if", condition: " " })];
    expect(replyText(brief)).toContain("We’ll also need to settle home and menu pages.");
    expect(checklistText(brief)).toBe("Not started until answered\n- Home and menu pages");
  });

  it("handles an empty brief in all formats", () => {
    const brief: Brief = { source: "", items: [], questions: [], laterQuestions: [], unused: [], rejected: [] };
    expect(replyText(brief)).toBe("Thanks for your message! I’d like to understand it properly before I give you a price.");
    expect(replyMarkdown(brief)).not.toContain("could you help me");
    expect(briefText(brief)).toBe("Confirmed\nNone.\n\nUnclear\nNone.\n\nMissing\nNone.");
    expect(briefMarkdown(brief)).toContain("## Confirmed");
    expect(checklistText(brief)).toBe("");
    expect(checklistMarkdown(brief)).toBe("");
  });
});

describe("unsupported facts in a reply", () => {
  it("compares equivalent spellings of prices, dates and numbers", () => {
    const brief = { ...fixture(), source: "Budget ₹१५,०००. Finish on February 15th. We need १२ pages and draft 2 by the 23rd." };
    expect(unsupportedFacts(brief, "1. For ₹15k, I'll do 12 pages. Finish १५ Feb, on the 15th. Draft २ by the 23rd.\n2) Got it.")).toEqual([]);
    expect(unsupportedFacts(brief, "New price ₹18,000. Finish 15 March. I can do 20 pages by the 24th.")).toEqual([
      "₹18,000", "15 March", "20", "24th",
    ]);
  });

  it("accepts answers, conditions and user titles, and checks whole dates and prices", () => {
    const brief = { ...fixture(), source: "Finish 15 Feb 2026 or 25 March 2027. ₹5,000. Ask for 8 pages." };
    const renamed = { ...item({ title: "25 layouts" }), renamed: true };
    brief.items.push(
      item({ answers: [{ decisionId: "pages.list", text: "6 pages" }], condition: "Only if 3 photos arrive" }),
      item({ origin: "user", title: "10 extra photos" }),
      renamed,
      item({ title: "Unverified 90 layouts" }),
    );
    expect(unsupportedFacts(brief, "6 pages, 3 photos, 10 extra photos and 25 layouts. 90 layouts, $5,000, 25 Feb 2027, 15 Feb 2027."))
      .toEqual(["90", "$5,000", "25 Feb 2027", "15 Feb 2027"]);
  });

  it("ignores list markers, keeps line-leading prices and dates, and reports each fact once", () => {
    const brief = { ...fixture(), source: "" };
    expect(unsupportedFacts(brief, "1. A heading\n  २) A second heading\n3.5 weeks and ३.५ weeks\n15. February\n₹15,000\n2026-02-15"))
      .toEqual(["3.5", "15. February", "₹15,000", "2026-02-15"]);
  });
});

describe("what the reply may not promise", () => {
  const reply = (message: string) => replyText(buildBrief(message, extractWithRules(message)));
  it("repeats a clear date as a wish and never as included work", () => {
    const text = reply("Need home and contact pages. I will send photos and text. Orders on WhatsApp. Finish before 15 February.");
    expect(text).toContain("You’d like it before 15 February. I’ll confirm the date along with the price.");
    expect(text).not.toMatch(/^- .*15 February|understand it:.*15 February/m);
  });
  it("puts the client's photos on the client's side", () => {
    const text = reply("Need home and contact pages. I will send photos and menu text.");
    expect(text).toContain("You’ll send the photos and menu text.");
    expect(text).not.toMatch(/^- .*photos|understand it:.*photos/im);
  });
  it("treats a model's own titles the same way as ours", () => {
    const source = "Home and menu page, plus online orders. We'll send the photos and the menu text. Need it before 15 February for the wedding season.";
    const point = (type: ExtractedPoint["type"], title: string, quote: string, decisionId?: string, said = quote): ExtractedPoint => ({ type, title, quote, settles: decisionId ? [{ decisionId, quote: said }] : [] });
    const text = replyText(buildBrief(source, [
      point("pages", "Home and menu page", "Home and menu page", "pages.list"), point("ordering", "Online orders", "online orders"),
      point("content", "Photos and menu text", "We'll send the photos and the menu text.", "content.who"),
      point("deadline", "Need it before 15 February for the wedding season", "Need it before 15 February for the wedding season.", "deadline.date", "before 15 February"),
    ]));
    expect(text).toContain("You’ll send the photos and menu text.");
    expect(text).toContain("You’d like it before 15 February for the wedding season.");
    expect(text).not.toMatch(/^- .*photos|understand it:.*photos/im);
    expect(text).not.toContain("settle");
  });
  it("asks about two different dates instead of choosing one", () => {
    const text = reply("Need home and contact pages. Finish before 15 February. Must be live by 1 February.");
    expect(text).not.toContain("You’d like it");
  });
  it("keeps the wished-for date off the tick boxes", () => {
    const message = "Need home and contact pages. Orders on WhatsApp. I will send photos and text. Finish before 15 February.";
    const list = checklistText(buildBrief(message, extractWithRules(message)));
    expect(list).toContain("Date, to agree with the price\n- Client wants it before 15 February");
    expect(list).not.toMatch(/\[ \].*15 February/);
  });
});
