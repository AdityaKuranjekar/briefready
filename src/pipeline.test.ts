import { describe, expect, it } from "vitest";
import { buildBrief } from "./engine/buildBrief";
import type { ItemType, Place } from "./engine/types";
import { extractWithRules } from "./extract/rules";
import { replyText } from "./reply";

type ExpectedItem = [type: ItemType, title: string, place: Place, quotes: string[]];

const thanks = "Thanks for your message!";
const soYouNeed = (work: string) => `${thanks} So you need ${work}.`;
const ask = "Before I give you a price, could you tell me:";
const confirmDate = "I’ll confirm the date with the price.";
const priceNext = "I’ll send you the price next.";
const contentQuestion = "Will you send the text and photos, or should I make them?";
const deadlineQuestion = "What date do you need it by?";
const pagesQuestion = "Which pages do you need? For example home, about and contact.";
const upkeepQuestion = "After launch, who keeps the website up to date: you, or me for a monthly fee?";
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
      soYouNeed("home, menu and contact pages, plus online orders, ready before 15 February, and you’ll send the photos and the menu text"),
      "", ask,
      "1. " + orderingQuestion,
      "2. " + upkeepQuestion,
      "", confirmDate,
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
      soYouNeed("a modern website, and you need it “quickly”"),
      "", ask,
      "1. " + pagesQuestion,
      "2. " + contentQuestion,
      "3. " + deadlineQuestion,
      "", priceNext,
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
      thanks + " Toh aapko one-page website aur WhatsApp pe order chahiye, aur photos aap bhejenge.",
      "", "Price batane se pehle, yeh bata dijiye:",
      "1. Kis date tak chahiye?",
      "2. Launch ke baad website kaun update karega: aap, ya main monthly fee par?",
      "", "Phir price batate hain.",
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
      thanks + " Toh aapko logo chahiye.",
      "", "Price batane se pehle, yeh bata dijiye:",
      "1. Yeh kahan use hoga: sirf online, ya print aur board par bhi?",
      "2. Kaun si files chahiye: PNG, vector, ya print wali?",
      "3. Koi logo ya brand jo aapko pasand ho? Naam ya link kaafi hai.",
      "", "Phir price batate hain.",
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
      soYouNeed("an Android app with UPI"),
      "", ask,
      "1. What should people be able to do in the app?",
      "2. " + contentQuestion,
      "3. " + deadlineQuestion,
      "", priceNext,
    ],
  },
  {
    name: "greeting only",
    message: "Hi",
    items: [],
    reply: [""],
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
      soYouNeed("a website with home, about and contact pages, plus orders on WhatsApp, ready before 15 February, and you’ll send the photos and the menu text"),
      "", ask,
      "1. " + upkeepQuestion,
      "", confirmDate,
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
    else expect(text.startsWith(thanks)).toBe(true);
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
