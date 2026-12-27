import { describe, expect, it } from "vitest";
import { buildBrief } from "../engine/buildBrief";
import type { ExtractedPoint, ReadingDetails } from "../engine/types";
import { replyText } from "../reply";
import { checkDetails, parseDetails } from "./proposals";
import { extractWithRules } from "./rules";

const gym = "Hi! We need a short video for our gym's opening. We'll send the clips and the logo.";
const build = (source: string, details?: ReadingDetails) => buildBrief(source, extractWithRules(source), details);
const wording = (question: string, decisionId = "video.channel", source = gym) =>
  checkDetails(source, { questions: [{ decisionId, question }] }).questions ?? [];

describe("question wording from the model", () => {
  it.each([
    ["video.channel", "Where will you show the video for your gym?"],
    ["video.channel", "Yeh video aap kahan dikhayenge?"],
    ["video.length", "How many videos do you need for your gym, and how long should each be?"],
  ])("accepts %s: %s", (id, question) => {
    expect(wording(question, id)).toEqual([{ decisionId: id, question }]);
  });

  it.each([
    ["a number", "Where will the 30 second video be shown?"],
    ["a number word", "Where will the three videos be shown?"],
    ["a date", "Will the video be shown on Monday?"],
    ["a price", "Where will the video be shown, for Rs extra?"],
    ["a link", "Will the video be shown on example.com?"],
    ["a name", "Where will Rahul show the video?"],
    ["a name first", "Rahul, where will the video be shown?"],
    ["a promise", "I will make the video free, where will it be shown?"],
    ["two questions", "Where will the video be shown? Who approves it?"],
    ["a statement", "The video will be shown where."],
    ["another decision", "What is your budget for the video?"],
    ["over 160 characters", "Where will the video be shown, " + "and also where ".repeat(12) + "?"],
  ])("rejects %s", (_, question) => {
    expect(wording(question)).toEqual([]);
  });

  it("keeps three at most, one for each decision, and drops unknown ids", () => {
    const questions = ["nope", "video.channel", "video.channel", "video.length", "deadline.date", "approval.who"].map((decisionId) => ({
      decisionId, question: { "video.channel": "Where will the video be shown?", "video.length": "How long should the video be?",
        "deadline.date": "What date do you need the video by?", "approval.who": "Who gives the final yes?" }[decisionId] ?? "Why?",
    }));
    expect(checkDetails(gym, { questions }).questions?.map(({ decisionId }) => decisionId)).toEqual(["video.channel", "video.length", "deadline.date"]);
  });

  it("replaces only the wording sent to the client, and keeps the standard one for a rejected line", () => {
    const brief = build(gym, { questions: [
      { decisionId: "video.channel", question: "Where will you show the video for your gym?" },
      { decisionId: "video.length", question: "Can I charge Rs 5000 for the video?" },
    ] });
    const asked = [...brief.questions, ...brief.laterQuestions];
    expect(asked.find(({ id }) => id === "video.channel")).toMatchObject({ ask: "Where will you show the video for your gym?", question: "Where will the video be shown?" });
    expect(asked.find(({ id }) => id === "video.length")?.ask).toBe("How many videos do you need, and how long is each?");
    expect(replyText(brief)).toContain("Where will you show the video for your gym?");
    expect(replyText(brief)).not.toContain("5000");
  });
});

describe("the extra question and the work list", () => {
  const source = "Please make a memorial video from our old family tapes.";

  it("shows one extra question as a suggestion, never as an item or in the reply", () => {
    const also = { question: "Do the old family tapes need to be digitised first?", quote: "old family tapes" };
    const brief = build(source, { also });
    expect(brief.also).toEqual(also);
    expect(brief.items).toEqual(build(source).items);
    expect(replyText(brief)).not.toContain("digitised");
  });

  it.each([
    { question: "Should the tapes be done for Rs 900?", quote: "old family tapes" },
    { question: "Should we digitise the tapes?", quote: "words that are not there" },
    { question: "I will digitise the tapes, okay?", quote: "old family tapes" },
  ])("drops a bad extra question: $question", (also) => {
    expect(build(source, { also }).also ?? null).toBeNull();
  });

  it("adds a job the word list misses, only with words from the message, and leaves it waiting", () => {
    const text = "We need a new menu card for our cafe.";
    const brief = build(text, { work: [{ type: "logo", quote: "menu card" }, { type: "app", quote: "a mobile game" }] });
    expect(brief.items.find(({ type }) => type === "logo")).toMatchObject({ place: "waiting" });
    expect(brief.items.some(({ type }) => type === "app")).toBe(false);
  });

  it.each([
    ["things they send", "We need a short video. We'll send the clips and the logo.", { type: "logo", quote: "the logo" }],
    ["a refused job", "We need a video. No website.", { type: "pages", quote: "website" }],
    ["words of another job", "We need a short video.", { type: "app", quote: "short video" }],
  ] as const)("does not accept %s as work", (_, text, proposal) => {
    expect(checkDetails(text, { work: [proposal] }).work ?? []).toEqual([]);
  });
});

describe("reading codes", () => {
  it.each(["hello are you there?", "need some design stuff", "You are such an idiot."])("builds nothing from %s", (source) => {
    const brief = buildBrief(source, []);
    expect(brief.reading?.kind).not.toBe("request");
    expect([brief.items, brief.questions, brief.laterQuestions]).toEqual([[], [], []]);
  });

  it("does not let a model block a request the code recognises", () => {
    expect(build(gym, { reading: { kind: "abusive", reason: "abuse" } }).items.length).toBeGreaterThan(0);
  });

  it("parses only known shapes and codes from the model", () => {
    expect(parseDetails({ reading: { kind: "abusive", reason: "work-request" }, work: "all", questions: [1, { decisionId: 2 }], also: "x" })).toEqual({});
    expect(parseDetails({ reading: { kind: "too-vague", reason: "unspecified-work" }, also: null })).toEqual({ reading: { kind: "too-vague", reason: "unspecified-work" } });
  });
});

describe("invisible characters", () => {
  it("reads through them and keeps quote positions in the original message", () => {
    const source = "We need a web\u200bsite and a lo\u202ego.";
    const brief = buildBrief(source, extractWithRules("We need a website and a logo."));
    expect(brief.source).toBe(source);
    const spans = brief.items.flatMap(({ evidence }) => evidence);
    expect(spans.map(({ quote }) => quote)).toContain("web\u200bsite");
    for (const span of spans) expect(source.slice(span.start, span.end)).toBe(span.quote);
  });
});

describe("a true quote attached to the wrong point", () => {
  const settled = (source: string, point: Omit<ExtractedPoint, "title">) =>
    buildBrief(source, [{ title: point.quote, ...point }]).items.filter(({ place }) => place === "clear").map(({ type }) => type);

  it.each([
    ["a date as a budget", "We need a website. Our budget is open. Launch by 20 January.", "budget", "budget", "budget.range", "by 20 January"],
    ["a count as a budget", "We need 3 posts. Budget later.", "budget", "Budget", "budget.range", "3 posts"],
    ["a delivery date as payment", "We need a website with payments. Delivery by Friday.", "payments", "payments", "payments.how", "Delivery"],
    ["an online shop as logo use", "We need a logo. Customers order online.", "logo", "logo", "logo.use", "online"],
    ["an email address as style", "We want a modern site. Mail us at hello.example.com today.", "style", "modern", "style.reference", "hello.example.com"],
    ["confirming bookings as approval", "I confirm each booking. We need approval too.", "approval", "approval", "approval.who", "I confirm each booking"],
    ["calling home as pages", "We need a website. Call me at home.", "pages", "website", "pages.list", "home"],
    ["sending a payment as content", "The website needs content. I will send the advance.", "content", "content", "content.who", "I will send the advance"],
    ["a phone call as booking", "We need appointments on the site. Call me tomorrow.", "booking", "appointments", "booking.how", "Call me"],
    ["a delivery name as form fields", "We need a contact form. My name is on the board.", "form", "contact form", "form.fields", "name"],
  ] as const)("does not settle %s", (_, source, type, quote, decisionId, evidence) => {
    expect(settled(source, { type, quote, settles: [{ decisionId, quote: evidence }] })).not.toContain(type);
  });
});
