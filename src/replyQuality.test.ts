/** Is the reply one a good freelancer would send unchanged? Every message here is invented. */
import { describe, expect, it } from "vitest";
import { buildBrief } from "./engine/buildBrief";
import { extractWithRules } from "./extract/rules";
import { replyText } from "./reply";

/** Message, words the read-back must repeat, decisions it must ask, decisions it must not ask. */
export type ReplyCase = [message: string, repeats: string[], asks: string, never: string];

export const banned = /\bsettle\b|production details|\bproperly\b|final approval|video production|\bcaptions item\b|by on\b|\bguarantee|\bfree\b|[₹$€£]|\bwe(?:['’]ll| will)\b|\bI(?:['’]ll| will) (?!confirm the date|send (?:you )?the price)/iu;
export const hinglish = /Toh aapko|Price batane se pehle/u;

export const read = (message: string) => {
  const brief = buildBrief(message, extractWithRules(message));
  return { brief, reply: replyText(brief) };
};

export function faults([message, repeats, asks, never]: ReplyCase, isHinglish = false): string[] {
  const { brief, reply } = read(message);
  const lines = reply.split("\n");
  const numbered = lines.filter((line) => /^\d+\. /u.test(line));
  const all = [...brief.questions, ...brief.laterQuestions];
  const asked = numbered.map((line) => all.find(({ ask }) => line.slice(3).startsWith(ask))?.id ?? "?");
  const readBack = lines[0] ?? "";
  const found: string[] = [];
  for (const words of repeats) if (!readBack.toLowerCase().includes(words.toLowerCase())) found.push("does not repeat: " + words);
  for (const id of asks.split(" ").filter(Boolean)) if (!asked.includes(id)) found.push("does not ask " + id);
  for (const id of never.split(" ").filter(Boolean)) if (asked.includes(id)) found.push("asks " + id);
  if (asked.includes("approval.who") && asked.length > 1) found.push("approval beside a price question");
  if (banned.test(reply)) found.push("banned: " + banned.exec(reply)![0]);
  if (numbered.length > 3) found.push("more than three questions");
  if (new Set(numbered.map((line) => line.slice(3))).size !== numbered.length) found.push("same question twice");
  if (reply.split(/\s+/u).length >= 110) found.push("110 words or more");
  if (hinglish.test(reply) !== isHinglish) found.push("wrong language");
  if ((reply.match(/confirm the date|Date price ke saath/gu) ?? []).length > 1) found.push("date line twice");
  return found.length ? [...found, "\n" + reply] : [];
}

const english: ReplyCase[] = [
  // web
  ["Need a website: home, about, contact. We have a logo.", ["a website", "home, about and contact pages", "you already have a logo"], "", "pages.list logo.use logo.exists logo.deliverables"],
  ["Need a landing page for my yoga classes.", ["a landing page for your yoga classes"], "pages.list", "hosting.who"],
  ["We want a website for our dental clinic with online appointment booking. Our opening is 20 January.", ["a website for your dental clinic", "appointment booking", "20 January"], "booking.how", "approval.who"],
  // logo and graphics
  ["Need a logo for my gym, bold", ["a bold logo for your gym"], "logo.use", "logo.exists"],
  ["Can you design a flyer for our music festival? We will send the text. Need it by 3 March.", ["a flyer for your music festival", "you’ll send the text", "by 3 March"], "logo.use", "deadline.date"],
  ["We need a logo for our salon, something elegant.", ["a logo for your salon", "“elegant”"], "logo.use", ""],
  // video
  ["We need a short video for our gym's opening. We'll send the clips and the logo. Something catchy. Need it by 20 January.", ["a short video for your gym’s opening", "“catchy”", "ready by 20 January", "you’ll send the clips and the logo"], "video.length video.channel", "video.footage logo.use logo.exists deadline.date"],
  ["Can you make two 30-second reels for our cafe?", ["two 30-second reels for your cafe"], "video.channel", "video.length"],
  ["Please edit 4 videos of our dance classes. We will send the clips.", ["4 videos of your dance classes edited", "you’ll send the clips"], "video.length", "video.footage"],
  // photo
  ["10 product photos on white background", ["10 product photos on white background"], "photo.location photo.use", "photo.count"],
  ["Need photos of our furniture for the catalogue.", ["photos of your furniture for the catalogue"], "photo.count photo.location", "content.who"],
  // social
  ["Need 12 Instagram posts for my boutique every month.", ["12 Instagram posts for your boutique"], "social.captions", "content.who"],
  ["We need 3 posts for LinkedIn about our accounting firm. We will write the captions.", ["3 posts for LinkedIn about your accounting firm", "you’ll write the captions"], "", "social.captions"],
  // writing
  ["Need 5 blog posts about home gardening, 800 words each.", ["5 blog posts about home gardening", "800 words each"], "writing.reviewer", "writing.length"],
  ["Please write website copy for our law office.", ["website copy for your law office"], "writing.length", "pages.list"],
  // documents
  ["Need a pitch deck for our food delivery startup, about 12 slides.", ["a pitch deck for your food delivery startup", "12 slides"], "document.content", "document.count pages.list"],
  ["Please format our annual report before 5 April.", ["your annual report formatted", "before 5 April"], "document.count", "deadline.date"],
  // translation
  ["Please translate our website to Hindi.", ["your website translated to Hindi"], "translation.scope", "translation.languages pages.list"],
  // app
  ["We need an Android app for our tuition centre.", ["an Android app for your tuition centre"], "app.features", "app.platform hosting.who"],
  ["Looking for an app with UPI payments for my grocery store.", ["an app with UPI payments for your grocery store"], "app.features", "payments.how"],
  // shop, events, mixed
  ["We're opening a bakery. We need a website with online orders. We'll send the photos.", ["a website with online orders", "you’ll send the photos"], "ordering.how", "approval.who"],
  ["Need a poster and 3 reels for our wedding planning business.", ["a poster", "3 reels for your wedding planning business"], "video.length", ""],
  ["Need a brochure for our solar panel company. We open on 20 January.", ["a brochure for your solar panel company", "20 January"], "logo.use", ""],
  ["Build a modern website for our architecture studio quickly.", ["a modern website for your architecture studio", "“quickly”"], "pages.list deadline.date", "approval.who"],
  ["Need a logo for our pet shop by Friday.", ["a logo for your pet shop"], "deadline.date", ""],
  ["Need home and contact pages. I will send photos and text. Orders on WhatsApp. Finish before 15 February.", ["home and contact pages", "you’ll send photos and text", "before 15 February"], "", "content.who ordering.how deadline.date"],
  ["Same as last time, please.", ["same as last time"], "", ""],
  ["Need an invitation video for our wedding.", ["an invitation video for your wedding"], "video.length", ""],
];

const mixed: ReplyCase[] = [
  ["Mujhe apne gym ke liye logo chahiye.", ["gym ke liye logo"], "logo.use", ""],
  ["Hi ji, one-page website chahiye. photos hum denge. WhatsApp pe order lena hai. online payment nahi chahiye.", ["one-page website", "photos aap bhejenge", "WhatsApp pe order"], "deadline.date", "ordering.how payments.how"],
  ["Humein apni coaching class ke liye website chahiye.", ["coaching class ke liye website"], "pages.list", "approval.who"],
  ["Mere salon ke liye 10 Instagram posts chahiye.", ["salon ke liye 10 Instagram posts"], "social.captions", ""],
  ["Humare hotel ki photos chahiye, 20 January tak.", ["hotel ki photos", "20 January tak"], "photo.location", "deadline.date"],
  ["Ek short video banana hai hamari dukaan ke liye. Clips hum denge.", ["dukaan ke liye", "video", "clips aap bhejenge"], "video.length", "video.footage"],
  ["Mujhe ek Android app chahiye apne clinic ke liye.", ["Android app", "clinic ke liye"], "app.features", "app.platform"],
  ["Logo aap bana do. Jaldi chahiye.", ["logo", "“jaldi”"], "logo.use", ""],
  ["Hamari shaadi ke liye invitation video chahiye.", ["shaadi ke liye", "video"], "video.length", ""],
  ["Mujhe apni dukaan ke liye poster chahiye.", ["dukaan ke liye poster"], "logo.use", ""],
  ["Humein 5 product photos chahiye apne online store ke liye.", ["5 product photos", "online store ke liye"], "photo.location", "photo.count"],
  ["Website chahiye mere restaurant ke liye, online orders bhi.", ["restaurant ke liye", "online orders"], "ordering.how", ""],
];

describe("replies a freelancer can send unchanged", () => {
  it.each(english)("%s", (...entry) => expect(faults(entry)).toEqual([]));
  it.each(mixed)("%s", (...entry) => expect(faults(entry, true)).toEqual([]));

  it("has 40 cases, a third of them Hinglish", () => {
    expect(english.length + mixed.length).toBe(40);
    expect(mixed.length).toBeGreaterThanOrEqual(12);
  });

  it("keeps the English frame for Devanagari", () => {
    expect(read("मुझे अपने gym के लिए logo चाहिए।").reply).toContain("So you need a logo.");
  });
});

describe("an AI read-back sentence", () => {
  const source = "Need a logo for my gym, bold. We need it by 20 January.";
  const withSummary = (summary: string) => replyText(buildBrief(source, extractWithRules(source), { summary }));
  const good = "So you need a bold logo for your gym, by 20 January.";

  it("is used when everything in it was said", () => {
    expect(withSummary(good).split("\n")[0]).toBe("Thanks for your message! " + good);
  });

  it.each([
    ["a new number", "So you need 3 bold logos for your gym, by 20 January."],
    ["a new date", "So you need a bold logo for your gym, by 25 January."],
    ["a name", "So you need a bold logo for your gym Ironclad, by 20 January."],
    ["new work", "So you need a bold logo and a website for your gym, by 20 January."],
    ["a promise", "So you need a bold logo for your gym, and I will deliver by 20 January."],
    ["a price", "So you need a bold logo for your gym for Rs 500, by 20 January."],
    ["a dropped date", "So you need a bold logo for your gym."],
    ["a question", "So you need a bold logo for your gym by 20 January?"],
  ])("falls back to code for %s", (_, summary) => {
    expect(withSummary(summary)).toBe(replyText(buildBrief(source, extractWithRules(source))));
  });
});

/** Gaps found by the first one-time run of 12 new messages (4 passed). Fixed after it, so no longer unseen. */
describe("gaps the first unseen run found", () => {
  it.each([
    ["a website where people can order bouquets online", "need a website where people can order bouquets online."],
    ["a logo and business cards for your new law firm", "We need a logo and business cards for our new law firm."],
    ["your wedding video edited, around 10 minutes", "Looking for someone to edit our wedding video, around 10 minutes long."],
    ["3 product descriptions for your candles", "Please write 3 product descriptions for our candles."],
    ["a 16 page admission brochure, ready by 1 March", "Our school needs a 16 page admission brochure by 1 March."],
    ["annual report design chahiye", "Humein apne NGO ki annual report design karwani hai."],
    ["apne tuition classes ka pamphlet chahiye", "Mere tuition classes ka ek pamphlet banana hai, Hindi aur English dono mein."],
  ])("says back %s", (words, message) => {
    expect(read(message).reply.split("\n")[0]).toContain(words);
  });
});
