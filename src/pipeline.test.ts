import { describe, expect, it } from "vitest";
import { buildBrief } from "./engine/buildBrief";
import type { ItemType, Place } from "./engine/types";
import { extractWithRules } from "./extract/rules";
import { replyText } from "./reply";

type ExpectedItem = [type: ItemType, title: string, place: Place, quotes: string[]];

const include = "Thanks for your message! Here’s what I’ve understood so far:";
const understood = (work: string) => `Thanks for your message! What you need, as I understand it: ${work}.`;
const clarify = "Thanks for your message! I’d like to understand it properly before I give you a price.";
const twoThings = "Before I price it, could you help me with two things?";
const notSure = "Not sure about something? Just say so.";
const threeQuestions = "Before I price it, could you help me with three things?";
const contentQuestion = "Will you send the text and photos, or should I make them?";
const approvalQuestion = "Will anyone else need to okay the final work, or just you?";
const deadlineQuestion = "What date do you need it by?";
const pagesQuestion = "Which pages do you need? For example home, about and contact.";
const orderingQuestion = "How should your customers order: a message on WhatsApp, an order form, or a cart with online payment?";

interface Scenario {
  name: string;
  message: string;
  items: ExpectedItem[];
  reply?: string[];
}

const scenarios: Scenario[] = [
  {
    name: "bakery site",
    message: "Hi! We’re opening a bakery. We need Home, menu and contact page, plus online orders. We'll send the photos and the menu text. Please finish before 15 February.",
    items: [
      ["pages", "Home, menu and contact page", "clear", ["Home, menu and contact page"]],
      ["ordering", "Online orders", "waiting", ["online orders"]],
      ["content", "Photos and menu text from the client", "clear", ["We'll send the photos and the menu text"]],
      ["deadline", "Finish before 15 February", "clear", ["before 15 February"]],
    ],
    reply: [
      understood("home, menu and contact page"),
      "",
      "You’ll send the photos and menu text.",
      "You’d like it before 15 February. I’ll confirm the date along with the price.", "",
      twoThings,
      "1. " + orderingQuestion,
      "2. " + approvalQuestion,
      "", notSure,
    ],
  },
  {
    name: "vague website",
    message: "Build a modern website quickly.",
    items: [
      ["style", "Modern", "waiting", ["modern"]],
      ["pages", "Website", "waiting", ["website"]],
      ["deadline", "Quickly", "waiting", ["quickly"]],
    ],
    reply: [
      clarify, "", threeQuestions,
      "1. " + pagesQuestion,
      "2. " + contentQuestion,
      "3. Is there a website whose look you like? A link is enough.", "", "We’ll also need to settle a quick turnaround.",
      "", notSure,
    ],
  },
  {
    name: "Hinglish request with a refusal",
    message: "Hi ji, one-page website chahiye. photos hum denge. WhatsApp pe order lena hai. online payment nahi chahiye.",
    items: [
      ["pages", "One-page website", "clear", ["one-page website"]],
      ["content", "Photos from the client", "clear", ["photos hum denge"]],
      ["ordering", "WhatsApp pe order", "clear", ["WhatsApp pe order"]],
    ],
    reply: [
      include, "- One-page website", "- WhatsApp pe order", "", "You’ll send the photos.", "",
      twoThings, "1. " + deadlineQuestion, "2. " + approvalQuestion,
      "", notSure,
    ],
  },
  {
    name: "logo with a corrected budget",
    message: "Hello! Logo aap bana do. Budget 5000. Actually budget is 8000 max.",
    items: [
      ["logo", "Logo aap bana do", "waiting", ["Logo aap bana do"]],
      ["budget", "Budget 5000", "waiting", ["Budget 5000"]],
      ["budget", "Budget is 8000 max", "clear", ["budget is 8000 max"]],
    ],
    reply: [
      clarify, "", threeQuestions,
      "1. Where will you use the logo: only on screens, or in print and on a signboard too?",
      "2. Which files or items do you need, such as PNGs, a vector file, or print-ready artwork?",
      "3. Are there any logos or brands you like? A name or a link is enough.",
      "", notSure,
    ],
  },
  {
    name: "Android app with UPI",
    message: "Hello, we need an Android app with UPI. Can you give us an estimate?",
    items: [
      ["app", "Android app", "waiting", ["Android app"]],
      ["payments", "UPI", "clear", ["UPI"]],
    ],
    reply: [
      understood("UPI"), "", threeQuestions,
      "1. What should people be able to do in the app?",
      "2. " + contentQuestion, "3. " + deadlineQuestion,
      "", notSure,
    ],
  },
  {
    name: "greeting only",
    message: "Hi",
    items: [],
    reply: [
      clarify, "", threeQuestions,
      "1. " + contentQuestion, "2. " + deadlineQuestion, "3. " + approvalQuestion,
      "", notSure,
    ],
  },
  {
    name: "contradictory deadlines",
    message: "Hi, please make a one-page site. It needs to launch by 10 January. It also needs to launch by 20 February.",
    items: [
      ["pages", "One-page site", "clear", ["one-page site"]],
      ["deadline", "Finish by 10 January", "waiting", ["by 10 January"]],
      ["deadline", "Finish by 20 February", "waiting", ["by 20 February"]],
    ],
  },
  {
    name: "page list with one refusal",
    message: "For the cafe please include Home, menu and contact page, no blog. We'll send the text.",
    items: [
      ["pages", "Home, menu and contact page", "clear", ["Home, menu and contact page"]],
      ["content", "Text from the client", "clear", ["We'll send the text"]],
    ],
  },
  {
    name: "long email",
    message: [
      "Hi there,",
      "",
      "Thanks for making time for us last week. The shop opened on the quiet side of town and we are finally getting to this. The neighbors have been lovely, and the first few weeks have gone by very quickly for all of us.",
      "",
      "For the website we need Home, about and contact pages. Customers can place orders on WhatsApp. We’ll send the photos and the menu text.",
      "Please finish before 15 February. My manager will give final approval.",
      "",
      "Best,",
      "Nisha",
    ].join("\n"),
    items: [
      ["pages", "Home, about and contact pages", "clear", ["Home, about and contact pages"]],
      ["ordering", "Orders on WhatsApp", "clear", ["orders on WhatsApp"]],
      ["content", "Photos and menu text from the client", "clear", ["We’ll send the photos and the menu text"]],
      ["deadline", "Finish before 15 February", "clear", ["before 15 February"]],
      ["approval", "My manager will give final approval", "clear", ["My manager will give final approval"]],
    ],
    reply: [
      include, "- A website with home, about and contact pages", "- Orders on WhatsApp",
      "", "You’ll send the photos and menu text.",
      "You’d like it before 15 February. I’ll confirm the date along with the price.",
    ],
  },
  {
    name: "same as last time",
    message: "Same as last time, please. Thanks for taking this on again!",
    items: [["other", "Same as earlier work", "waiting", ["Same as last time"]]],
  },
  {
    name: "like the old one",
    message: "Could you make it like the old one? Thanks!",
    items: [["other", "Same as earlier work", "waiting", ["like the old one"]]],
  },
  {
    name: "two separate style words",
    message: "We need a website. Please keep it modern and simple.",
    items: [
      ["pages", "Website", "waiting", ["website"]],
      ["style", "Modern", "waiting", ["modern", "simple"]],
    ],
  },
  {
    name: "designer provides content",
    message: "Hi Morgan! Please write the text. We already have a logo.",
    items: [
      ["content", "Text to create", "clear", ["Please write the text"]],
      ["logo", "We already have a logo", "waiting", ["We already have a logo"]],
    ],
  },
  {
    name: "form details and destination",
    message: "Hello from the repair shop. Contact form with name, phone and message, by email. We only have a domain.",
    items: [
      ["form", "Contact form with name, phone and message, by email", "clear", ["Contact form with name, phone and message, by email"]],
      ["hosting", "We only have a domain", "clear", ["We only have a domain"]],
    ],
  },
  {
    name: "video and social deliverables",
    message: "Can you make two 30-second reels? We also need 3 posts for Instagram. We’ll send the photos.",
    items: [
      ["video", "Two 30-second reels", "clear", ["two 30-second reels"]],
      ["social", "3 posts for Instagram", "clear", ["3 posts for Instagram"]],
      ["content", "Photos from the client", "clear", ["We’ll send the photos"]],
    ],
  },
  {
    name: "budget contradiction without a correction",
    message: "For the logo, budget 5000. Budget is 8000 max. Let me know.",
    items: [
      ["logo", "Logo", "waiting", ["logo"]],
      ["budget", "Budget 5000", "waiting", ["budget 5000"]],
      ["budget", "Budget is 8000 max", "waiting", ["Budget is 8000 max"]],
    ],
  },
];

describe("whole client messages", () => {
  it.each(scenarios)("$name", ({ message, items, reply }) => {
    const points = extractWithRules(message);
    const brief = buildBrief(message, points);
    const text = replyText(brief);
    expect(brief.rejected.every(({ reason }) => reason === "negated")).toBe(true);
    expect(brief.items.filter(({ label }) => label !== "missing").map((item) => [
      item.type, item.title, item.place, item.evidence.map(({ quote }) => quote),
    ])).toEqual(items);
    for (const item of brief.items) {
      for (const { start, end, quote } of item.evidence) {
        expect(message.slice(start, end)).toBe(quote);
      }
    }
    if (reply) expect(text).toBe(reply.join("\n"));
    else expect([include, understood("").slice(0, -1), clarify].some((opening) => text.startsWith(opening))).toBe(true);
  });

  it("lets only the later budget settle the decision after an explicit correction", () => {
    const message = "Budget 5000. Actually budget is 8000 max.";
    const points = extractWithRules(message);
    expect(points.map(({ quote, settles }) => [quote, settles])).toEqual([
      ["Budget 5000", []],
      ["budget is 8000 max", [{ decisionId: "budget.range", quote: "budget is 8000 max" }]],
    ]);
    const budgets = buildBrief(message, points).items.filter(({ type }) => type === "budget");
    expect(budgets.map(({ label, openDecisions }) => [label, openDecisions])).toEqual([
      ["unclear", ["budget.range"]],
      ["confirmed", []],
    ]);
  });

  it("extracts vague style words as distinct points before the engine groups their evidence", () => {
    expect(extractWithRules("Keep it modern and simple.").map(({ type, quote }) => [type, quote])).toEqual([
      ["style", "modern"],
      ["style", "simple"],
    ]);
  });
});
