import { describe, expect, it } from "vitest";
import { buildBrief } from "./buildBrief";
import { unanswered } from "./slots";
import { extractWithRules } from "../extract/rules";
import { replyText } from "../reply";
import type { QuestionProposal } from "./types";

/** Every message here is invented. */
describe("a question is dropped or halved when the message already states its slot", () => {
  it.each([
    ["How many products or subjects should I photograph?", "Can you shoot our menu? About 30 dishes."],
    ["Will you send the footage, or should I film it?", "Want 8 reels a month. we shoot, you edit"],
    ["How many videos do you need?", "Want 8 reels a month."],
    ["Will you supply the content, or should I draft it?", "Our deck has 14 slides, content is final."],
    ["How long should each piece be?", "A monthly newsletter, 600 words."],
    ["How many pieces do you need?", "A monthly newsletter, 600 words."],
    ["How will you use the photos?", "We need them for Zomato and Instagram."],
    ["Which languages should I translate it into?", "Please translate our website from English to Marathi."],
    ["Which pages, sections or files would you like translated?", "Please translate our website from English to Marathi, about 20 pages."],
    ["How many posts do you need, and for which platforms?", "Instagram handle karna hai, roz 1 post."],
    ["Captions aap likhenge, ya main likhoon?", "Captions hum denge."],
    ["How will you use it? For example, will you present it live, email it, or print it?", "Make our pitch deck better before we meet investors."],
  ])("drops %s", (question, message) => expect(unanswered(question, message)).toBeUndefined());

  it.each([
    ["How many videos do you need, and how long is each?", "Want 8 reels a month.", "How long is each one?"],
    ["How many pieces do you need, and how long should each be?", "Product descriptions for 40 candles.", "How long should each one be?"],
    ["Will you send the text and photos, or should I make them?", "We will give the text.", "Will you send the photos too, or should I arrange them?"],
  ])("halves %s", (question, message, left) => expect(unanswered(question, message)).toBe(left));

  it.each([
    ["How many videos do you need?", "We want a few reels."],
    ["How many videos do you need?", "We want 2-3 reels."],
    ["How long should each video be?", "Keep the reels short, a reasonable length."],
    ["What date do you need it by?", "Need it ASAP."],
    ["Which date is that?", "We meet investors next Tuesday."],
    ["What budget do you have in mind?", "Budget is flexible."],
    ["How many illustrations do you need?", "A children's book, 24 pages."],
    ["How long should each short clip be?", "4 episodes, roughly an hour each. Also some short clips."],
    ["Do you have the raw recordings?", "Podcast editing, 4 episodes."],
    ["Will you send the pictures, or should I arrange them?", "We will give text but no pictures."],
    ["Where should the shoot happen?", "We need them for Instagram."],
    ["How many posts do you need?", "We have 1500 customer numbers."],
  ])("keeps %s when the message only says %s", (question, message) => expect(unanswered(question, message)).toBe(question));
});

const rules = (message: string) => replyText(buildBrief(message, extractWithRules(message)));
const asked = (reply: string) => reply.split("\n").filter((line) => /^\d+\. /u.test(line)).map((line) => line.slice(3));
const ai = (message: string, questions: QuestionProposal[]) => buildBrief(message, extractWithRules(message), { reading: { kind: "request", reason: "work-request" }, questions });

describe("the model's questions come first", () => {
  const podcast = "Podcast editing. 4 episodes, roughly an hour each. Clean up the audio and cut the ums. Also some short clips for social media.";
  const three: QuestionProposal[] = [
    { decisionId: "new", question: "Are the raw recordings on separate tracks?", quote: "Clean up the audio" },
    { decisionId: "new", question: "How many short clips do you want from each episode?", quote: "some short clips" },
    { decisionId: "new", question: "Do you have rights to the music you use?", quote: "Podcast editing" },
  ];
  it("asks up to three questions our list does not know, in the model's order", () => {
    expect(ai(podcast, three).questions.map(({ ask }) => ask)).toEqual(three.map(({ question }) => question));
  });
  it.each([
    { decisionId: "new", question: "Can I see the script?" },
    { decisionId: "new", question: "Can I see the script?", quote: "a script of theirs" },
    { decisionId: "new", question: "Shall I send all 90 files?", quote: "Podcast editing" },
    { decisionId: "new", question: "Is $50 per episode okay?", quote: "4 episodes" },
    { decisionId: "new", question: "How long is each episode?", quote: "4 episodes" },
    { decisionId: "new", question: "Should Priya join the call?", quote: "Podcast editing" },
  ])("drops an unsafe or answered one: $question", (bad) => {
    expect(ai(podcast, [bad]).questions.map(({ ask }) => ask)).not.toContain(bad.question);
  });
  it("takes an answer to a question of its own, and stops asking it", async () => {
    const { answerDecision, settlesDecision } = await import("./buildBrief");
    const brief = ai(podcast, three);
    const { id } = brief.questions[0]!;
    expect(settlesDecision(id, "you decide")).toBe(false);
    const after = answerDecision(brief, id, "Yes, separate tracks");
    expect(after.questions.map((question) => question.id)).not.toContain(id);
    expect(replyText(after)).toContain("Yes, separate tracks");
  });
  it("adds at most enough of its own to reach two, never a reviewer", () => {
    const brief = ai("Need product descriptions for my candle shop, 40 candles.", []);
    const one = ai("Need product descriptions for my candle shop, 40 candles.", [{ decisionId: "new", question: "Do you have notes on each candle?", quote: "40 candles" }]);
    expect(brief.questions.length).toBeLessThanOrEqual(2);
    expect(one.questions).toHaveLength(2);
    expect([...brief.questions, ...one.questions].map(({ id }) => id)).not.toContain("writing.reviewer");
  });
  it("keeps our wording for a date that needs one, even beside three of the model's", () => {
    const brief = ai(podcast + " Needed by next Tuesday.", three);
    expect(brief.questions).toHaveLength(3);
    expect(brief.questions.map(({ ask }) => ask)).toContain("You said “by next Tuesday”. Which date is that?");
  });
});

describe("the rules alone do not pretend to know a job", () => {
  it.each([
    "Podcast editing. 4 episodes, roughly an hour each. Clean up the audio and cut the ums. Also some short clips for social media.",
    "Need illustrations for a children's book. 24 pages, watercolor style. My sister wrote the story. She has some sketches already.",
    "My shop's Google listing is a mess and nobody finds us. Can you fix it?",
  ])("%s", (message) => {
    const reply = rules(message);
    expect(reply.split("\n")[0]).toBe("Thanks for your message!");
    expect(asked(reply)).toEqual([
      "What would you like to have at the end?",
      "What date do you need it by?",
      "Is there an example you like? A link or a photo is enough.",
    ]);
  });

  it("asks nothing about pages or languages that a translation already states", () => {
    const reply = rules("Please translate our website from English to Marathi, about 20 pages, and make sure it sounds natural.");
    expect(reply).not.toMatch(/Which pages|Which languages/u);
  });
});

describe("other things the live test found", () => {
  it("does not take the date for a quote as the date of the work", () => {
    const reply = rules("We need a logo. Can you send a quote by tomorrow?");
    expect(reply).not.toMatch(/tomorrow/iu);
    const brief = buildBrief("Can you send a quote by tomorrow? We need a logo.", extractWithRules("Can you send a quote by tomorrow? We need a logo."));
    expect([...brief.questions, ...brief.laterQuestions].map(({ ask }) => ask)).toContain("What date do you need it by?");
  });
  it("keeps the event date in a Hinglish opening", () => {
    expect(rules("Meri beti ki shaadi hai 22 February ko, logo banana hai.").split("\n")[0]).toContain("22 February");
  });
  it("counts “about 30 dishes” as an answer", () => {
    const brief = buildBrief("Can you take photos of our menu? About 30 dishes, natural light.", [
      { type: "photo", title: "Photos", quote: "photos", settles: [{ decisionId: "photo.count", quote: "About 30 dishes" }] },
    ]);
    expect(brief.items.find(({ type }) => type === "photo")!.openDecisions).not.toContain("photo.count");
  });
  it("counts “we shoot” as who films", () => {
    const brief = buildBrief("Want 2 reels. we shoot, you edit", [
      { type: "video", title: "Reels", quote: "2 reels", settles: [{ decisionId: "video.footage", quote: "we shoot" }] },
    ]);
    expect(brief.items.flatMap(({ openDecisions }) => openDecisions)).not.toContain("video.footage");
  });
  it("accepts a plain Hinglish opening with joining words", async () => {
    const { honestSummary } = await import("../extract/proposals");
    const message = "Meri beti ki shaadi hai 22 February ko, invitation card design karna hai. WhatsApp pe bhejna hai sabko.";
    expect(honestSummary("Toh aapko beti ki shaadi ke liye invitation card design chahiye, jo 22 February ko hai aur WhatsApp pe bhejna hai sabko.", message)).toBe(true);
  });
  it("never asks for topics when the text already exists", async () => {
    const { unanswered } = await import("./slots");
    expect(unanswered("What topics should I cover?", "Can you proofread my PhD thesis on marine biology?")).toBeUndefined();
    expect(unanswered("What topics should I cover?", "We need 4 blog posts a month")).toBeDefined();
    expect(unanswered("How long should each one be?", "Can you proofread my PhD thesis on marine biology?")).toBeUndefined();
  });
  it("always asks for a date when the client says ASAP", () => {
    const source = "We need a logo for our new gym. Something bold, and we need it ASAP. How much would this cost?";
    const asked = (questions: { decisionId: string; question: string; quote: string }[]) => buildBrief(source,
      [{ type: "logo", title: "Logo", quote: "a logo", settles: [] }], { questions, summary: "So you need a logo for your new gym." }).questions.map(({ id }) => id);
    const files = { decisionId: "logo.files", question: "Which files do you need for the logo?", quote: "a logo" };
    const use = { decisionId: "logo.use", question: "Where will you use the logo?", quote: "our new gym" };
    expect(asked([files])).toContain("deadline.date");
    expect(asked([files, use])).toContain("deadline.date");
    const bold = { decisionId: "new", question: "Which brands do you find bold?", quote: "Something bold" };
    expect(asked([files, bold, use]).slice(0, 1)).toEqual(["logo.use"]);
    expect(asked([files, use])).toEqual(["logo.use", "logo.reference", "deadline.date"]);
    expect(asked([{ decisionId: "deadline.date", question: "What date do you need the logo by?", quote: "ASAP" }, files]).filter((id) => id === "deadline.date")).toHaveLength(1);
  });
  it("puts the costliest open thing first when the model forgets it", () => {
    const source = "Hi, I need a modern website for my bakery, with online orders.";
    const brief = buildBrief(source, [{ type: "payments", title: "Online orders", quote: "online orders", settles: [] }],
      { questions: [{ decisionId: "hosting.who", question: "Do you have a domain and hosting?", quote: "website" }], summary: "So you need a modern website for your bakery." });
    expect(brief.questions[0]!.id).toBe("payments.how");
    const logo = buildBrief("We need a logo for our new gym.", [{ type: "logo", title: "Logo", quote: "a logo", settles: [] }],
      { questions: [], also: { question: "Where will your new logo be used?", quote: "a logo" }, summary: "So you need a logo for your new gym." });
    expect(logo.questions.map(({ id }) => id)).toContain("logo.use");
    expect(logo.also).toBeNull();
  });
});
