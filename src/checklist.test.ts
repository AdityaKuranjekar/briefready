import { describe, expect, it } from "vitest";
import { buildBrief, removeItem } from "./engine/buildBrief";
import type { ExtractedPoint, ItemType } from "./engine/types";
import { extractWithRules } from "./extract/rules";
import { briefMarkdown, briefText, checklistText, replyText, rowTitle } from "./reply";

const bakery = "Build a modern website quickly for our bakery. It needs 4 pages: Home, Menu, About and Contact. Customers should be able to order online. We will send the photos. Need it before 15 February. Keep it simple.";
const read = (message: string) => buildBrief(message, extractWithRules(message));
const point = (type: ItemType, quote: string, decisionId?: string, title = quote): ExtractedPoint =>
  ({ type, title, quote, settles: decisionId ? [{ decisionId, quote }] : [] });
/** Hand-written to look like a model that quotes whole sentences. */
const sentencesAsPoints = (): ExtractedPoint[] => [
  point("pages", "It needs 4 pages: Home, Menu, About and Contact.", undefined, "It needs 4 pages"),
  { type: "pages", title: "Pages", quote: "Home, Menu, About and Contact.", settles: [{ decisionId: "pages.list", quote: "Home, Menu, About and Contact." }] },
  point("ordering", "Customers should be able to order online.", undefined, "Customers should be able to order online"),
  point("content", "We will send the photos.", "content.who", "We will send the photos"),
  point("deadline", "Need it before 15 February.", "deadline.date", "Need it before 15 February"),
  { type: "deadline", title: "15 February", quote: "15 February.", settles: [{ decisionId: "deadline.date", quote: "15 February." }] },
];

describe.each([
  ["our rules", () => read(bakery)],
  ["quoted sentences", () => buildBrief(bakery, sentencesAsPoints())],
])("the bakery message, read by %s", (_, build) => {
  it("lists each page and the ordering as work, the photos as theirs and the rest to be confirmed", () => {
    const list = checklistText(build());
    const [work, rest] = list.split("\n\nFrom the client\n");
    expect(work).toBe("[ ] Home page\n[ ] Menu page\n[ ] About page\n[ ] Contact page\n[ ] Online ordering (to be confirmed: how customers order)");
    expect(rest).toMatch(/^- Photos\n\nTo be confirmed\n/u);
    expect(replyText(build())).not.toMatch(/plus order\b/u);
    expect(rest).toContain("\n- Updates after launch\n");
    expect(rest).not.toContain("Online ordering");
    expect(rest).toContain("Date, to agree with the price\n- Client wants it before 15 February");
  });

  it("uses nouns for titles", () => {
    const titles = build().items.map(rowTitle);
    expect(titles).toEqual(expect.arrayContaining(["4 pages: Home, Menu, About and Contact", "Photos from the client", "Wants it before 15 February", "Online ordering"]));
    expect(titles.filter((title) => /^(?:It|Need|We|Customers)\b/u.test(title))).toEqual([]);
  });

  it("never shows a quote inside another quote of the same item", () => {
    for (const item of build().items) {
      const quotes = item.evidence.map(({ quote }) => quote.replace(/[.,;!\s]+$/u, ""));
      quotes.forEach((quote, at) => expect(quotes.filter((other, other_at) => other_at !== at && other.includes(quote))).toEqual([]));
    }
  });
});

it("does not count a page nobody named", () => {
  const brief = read("Build a website with 5 pages: Home, Menu, About and Contact.");
  expect(brief.items.find(({ type }) => type === "pages")?.openDecisions).toContain("pages.list");
  expect(checklistText(brief)).toContain("(to be confirmed: which pages)");
  expect(checklistText(brief)).not.toContain("Home page");
});

it("leaves a refused page out of the checklist", () => {
  expect(checklistText(read("Please include Home, menu and contact page, no blog."))).not.toMatch(/\[ \].*blog|blog page/iu);
});

describe("the brief stands on its own", () => {
  it("opens with their words, then the work, what is settled and open, and the questions", () => {
    const text = briefText(read(bakery));
    expect(text.startsWith("Original request\n" + bakery + "\n\nDeliverables\n- Home page\n")).toBe(true);
    const order = ["Original request", "Deliverables", "\nConfirmed\n", "\nUnclear\n", "\nMissing\n", "Questions for the client\n1. How should your customers order"].map((part) => text.indexOf(part));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(order).not.toContain(-1);
    expect(text).toContain("To be confirmed: How should customers order?");
    expect(briefMarkdown(read(bakery))).toContain("## Original request\n> Build a modern website quickly");
  });

  it("says plainly when nothing is confirmed", () => {
    expect(briefText(read("Need something nice soon."))).toContain("Confirmed\nNothing is confirmed yet.");
  });

  it("lists what to tick for a message with no details", () => {
    expect(checklistText(read("Build a modern website quickly"))).toBe([
      "[ ] Website (to be confirmed: which pages)",
      "",
      "To be confirmed",
      "- Modern look",
      "- Timing: “quickly”",
      "- Content",
      "- Approval",
      "- Updates after launch",
    ].join("\n"));
  });
});

describe("timing words", () => {
  const deadlines = (message: string) => read(message).items.filter(({ type }) => type === "deadline");

  it("lets the date settle it and keeps the vague word in sight", () => {
    const brief = read(bakery);
    expect(deadlines(bakery)).toMatchObject([{ label: "confirmed", openDecisions: [], vagueWords: [{ quote: "quickly" }] }]);
    expect(brief.questions.map(({ id }) => id)).not.toContain("deadline.date");
    expect(briefText(brief)).toContain("Vague word: “quickly”. The date is what counts.");
    expect(replyText(brief)).toContain("ready before 15 February");
  });

  it("does not let an event date or a doubtful date swallow the hurry", () => {
    expect(deadlines("Need a website quickly. Our wedding is on 15 February.").every(({ openDecisions }) => openDecisions.length > 0)).toBe(true);
    expect(deadlines("Need a website ASAP, maybe by 15 February.").every(({ openDecisions }) => openDecisions.length > 0)).toBe(true);
  });

  it.each(["Need a website. No rush. Actually we need it ASAP.", "Need a website ASAP. There is no hurry at all."])("asks which is meant in %s", (message) => {
    const brief = read(message);
    expect(deadlines(message).some(({ label }) => label === "confirmed")).toBe(false);
    expect(brief.questions[0]?.ask ?? "").toMatch(/no (?:rush|hurry).*ASAP|ASAP.*no (?:rush|hurry)/iu);
  });

  it("keeps two dates and two budgets open", () => {
    const brief = read("A website. Launch by 10 January. Launch by 20 February. Budget is 5000. Budget is 9000.");
    for (const { type, openDecisions } of brief.items) if (type === "deadline" || type === "budget") expect(openDecisions).not.toEqual([]);
    expect(replyText(brief)).toContain("Which date");
  });
});

it("keeps the checklist sound after a point is removed", () => {
  const brief = read(bakery);
  expect(checklistText(removeItem(brief, brief.items.find(({ type }) => type === "pages")!.id))).not.toContain("Home page");
});
