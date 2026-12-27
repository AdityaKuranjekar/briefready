import type { Decision, ItemType } from "./types";

/** The written test for "clear": an item is clear only when every decision listed for its type is settled.
 *  This table is our own judgement. It will be checked against our survey of freelancers. */
export const DECISIONS: Decision[] = [
  { id: "pages.list", type: "pages", question: "Which pages do you need?", ask: "Which pages do you need? For example home, about and contact.", why: "The number of pages sets most of the work.", options: ["One page", "Home, about, contact"], rework: 3 },
  { id: "ordering.how", type: "ordering", question: "How should customers order?", ask: "How should your customers order: a message on WhatsApp, an order form, or a cart with online payment?", why: "A WhatsApp button and a full cart are very different jobs.", options: ["Message on WhatsApp", "Order form", "Cart with online payment"], rework: 3 },
  { id: "payments.how", type: "payments", question: "How should people pay?", ask: "Should people pay online, or on delivery?", why: "Online payment needs an account and extra testing.", options: ["Pay online", "Pay on delivery"], rework: 3 },
  { id: "booking.how", type: "booking", question: "Should a booking be confirmed at once, or by you?", ask: "When someone books, should it be confirmed at once, or do you want to confirm each one?", why: "Instant booking needs a live calendar.", options: ["Confirmed at once", "I confirm each one"], rework: 3 },
  { id: "form.fields", type: "form", question: "What should the form ask for, and where should it go?", ask: "What should the form ask for, and who should receive it?", why: "It decides what we build and who gets the message.", options: ["Name, phone and message, by email"], rework: 1 },
  { id: "content.who", type: "content", question: "Who will give the text and photos?", ask: "Will you send the text and photos, or should I make them?", why: "Writing and photography are separate work.", options: ["I will send them", "Please make them"], rework: 2 },
  { id: "style.reference", type: "style", question: "Which website do you like the look of?", ask: "Is there a website whose look you like? A link is enough.", why: "Style words mean different things to different people.", options: [], rework: 2 },
  { id: "logo.exists", type: "logo", question: "Do you already have a logo?", ask: "Do you already have a logo, or should I design one?", why: "Designing one is separate work.", options: ["Yes, I will send it", "No, please design one"], rework: 2 },
  { id: "logo.use", type: "logo", question: "Where will the logo be used?", ask: "Where will you use the logo: only on screens, or in print and on a signboard too?", why: "A signboard or print needs different files than a phone screen.", options: ["Phone and web only", "Print or signboard too"], rework: 2 },
  { id: "deadline.date", type: "deadline", question: "What date do you need it by?", ask: "What date do you need it by?", why: "A date tells us what fits.", options: [], rework: 2 },
  { id: "budget.range", type: "budget", question: "What budget range do you have in mind?", ask: "What budget do you have in mind?", why: "It helps us suggest what fits.", options: [], rework: 2 },
  { id: "approval.who", type: "approval", question: "Who gives the final yes?", ask: "Will anyone else need to okay the final work, or just you?", why: "So we both know when it is finished.", options: ["I do", "I decide with others"], rework: 2 },
  { id: "hosting.who", type: "hosting", question: "Do you already have a domain and hosting?", ask: "Do you already have a domain and hosting?", why: "Someone has to set it up and pay for it.", options: ["Yes, both", "Only a domain", "Neither"], rework: 1 },
  { id: "app.platform", type: "app", question: "Where should the app run?", ask: "Should the app run on Android, iPhone, or both?", why: "Each platform adds work.", options: ["Android", "iPhone", "Both", "Web only"], rework: 3 },
  { id: "app.features", type: "app", question: "What should people be able to do in the app?", ask: "What should people be able to do in the app?", why: "The list of actions sets most of the work.", options: [], rework: 3 },
  { id: "video.length", type: "video", question: "How many videos, and how long is each?", ask: "How many videos do you need, and how long is each?", why: "Length and count set the editing time.", options: [], rework: 3 },
  { id: "social.count", type: "social", question: "How many posts, and for which platforms?", ask: "How many posts do you need, and for which platforms?", why: "The count sets the work.", options: [], rework: 2 },
  { id: "other.done", type: "other", question: "What would the finished work look like?", ask: "What should this look like when it is finished?", why: "It tells us when this part is done.", options: [], rework: 2 },
];
export const decisionsFor = (type: ItemType) => DECISIONS.filter((d) => d.type === type);
/** Decisions every project needs. If the request never mentions them, they are Missing. */
export const ALWAYS_NEEDED: ItemType[] = ["content", "deadline", "approval"];

/** What an answer to each decision must contain. A quote that does not fit is ignored, so a model cannot settle
 *  "How should customers order?" with an unrelated phrase. "other" and "app.features" have no pattern on purpose:
 *  a quote cannot prove that list is complete, so a person must settle it. */
export const ANSWERS: Record<string, RegExp> = {
  "pages.list": /\bpages?\b|\b(?:home|about|contact|menu|gallery|landing|services)\b/iu,
  "ordering.how": /\b(?:whats\s?app|form|cart|checkout|phone|call|dm|instagram)\b/iu,
  "payments.how": /\b(?:upi|cards?|razorpay|stripe|paypal|cash|cod|delivery|online|gateway|g\s?pay|paytm|bank)\b/iu,
  "booking.how": /\b(?:confirm\w*|instant\w*|calendar|manual\w*|call|whats\s?app|approve\w*|calendly|auto(?:matic\w*)?)\b/iu,
  "form.fields": /\b(?:name|e-?mail|phone|message|address|fields?)\b/iu,
  "content.who": /\b(?:send|provide|give|write|supply|share|ready|have|denge|dunga|dungi|bhej\w*|create|shoot|likh\w*)\b/iu,
  "style.reference": /https?:|www\.|\.(?:com|in|co|org|net)\b|\b[Ll]ike\s+[A-Z]/u,
  "logo.exists": /\blogo\b/iu,
  "logo.use": /\b(?:web(?:site)?|online|app|instagram|insta|social|print\w*|sign\s?boards?|banner|cards?|packag\w*|menu|t-?shirts?|svg|png|pdf|ai\s+file)\b/iu,
  "deadline.date": /\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b|\d{1,2}\s*[/.-]\s*\d|\d(?:st|nd|rd|th)\b|\b\d+\s*(?:days?|weeks?|months?|din|hafte|mahine)\b|\b(?:mon|tues|wednes|thurs|fri|satur|sun)day\b|\b(?:tomorrow|today|tonight|diwali|holi|christmas|eid)\b/iu,
  "budget.range": /\d/u,
  "approval.who": /\b(?:approv\w*|final\w*|sign\s?-?off|decid\w*|confirm\w*)\b/iu,
  "hosting.who": /\b(?:domain|hosting|server)\b/iu,
  "app.platform": /\b(?:android|ios|iphone|ipad|web|play\s?store|app\s?store)\b/iu,
  "video.length": /\d/u,
  "social.count": /\d|(?<!\b(?:we|i)\s)\b(?:one|two|three|four|five|six|ek|do|teen)\s+(?:[\w-]+\s+){0,2}posts?\b/iu,
};
/** One item each per project: a passing mention ("a website") joins the detailed one ("home and menu page"). */
export const ONE_ITEM: ItemType[] = ["pages", "ordering", "payments", "booking", "content", "style", "logo", "approval", "hosting", "app"];
/** A project can have several of these, each a separate job, so one answer settles one of them. */
export const PER_ITEM: ItemType[] = ["form", "video", "social", "other"];
/** A project has one of these, so two different ones are a contradiction to ask about. */
export const SINGLE_VALUE: ItemType[] = ["deadline", "budget"];
