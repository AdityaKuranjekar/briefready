import type { Decision, ItemType } from "./types";

/** The written test for "clear": an item is clear only when every decision listed for its type is settled.
 *  This table is our own judgement. It will be checked against our survey of freelancers. */
export const DECISIONS: Decision[] = [
  { id: "pages.list", type: "pages", question: "Which pages do you need?", why: "The number of pages sets most of the work.", options: ["One page", "Home, about, contact"], rework: 3 },
  { id: "ordering.how", type: "ordering", question: "How should customers order?", why: "A WhatsApp button and a full cart are very different jobs.", options: ["Message on WhatsApp", "Order form", "Cart with online payment"], rework: 3 },
  { id: "payments.how", type: "payments", question: "How should people pay?", why: "Online payment needs an account and extra testing.", options: ["Pay online", "Pay on delivery"], rework: 3 },
  { id: "booking.how", type: "booking", question: "Should a booking be confirmed at once, or by you?", why: "Instant booking needs a live calendar.", options: ["Confirmed at once", "I confirm each one"], rework: 3 },
  { id: "form.fields", type: "form", question: "What should the form ask for, and where should it go?", why: "It decides what we build and who gets the message.", options: ["Name, phone and message, by email"], rework: 1 },
  { id: "content.who", type: "content", question: "Who will give the text and photos?", why: "Writing and photography are separate work.", options: ["I will send them", "Please make them"], rework: 2 },
  { id: "style.reference", type: "style", question: "Which website do you like the look of?", why: "Style words mean different things to different people.", options: [], rework: 2 },
  { id: "logo.exists", type: "logo", question: "Do you already have a logo?", why: "Designing one is separate work.", options: ["Yes, I will send it", "No, please design one"], rework: 2 },
  { id: "deadline.date", type: "deadline", question: "What date do you need it by?", why: "A date tells us what fits.", options: [], rework: 2 },
  { id: "budget.range", type: "budget", question: "What budget range do you have in mind?", why: "It helps us suggest what fits.", options: [], rework: 2 },
  { id: "approval.who", type: "approval", question: "Who gives the final yes?", why: "So we both know when it is finished.", options: ["I do", "I decide with others"], rework: 2 },
  { id: "hosting.who", type: "hosting", question: "Do you already have a domain and hosting?", why: "Someone has to set it up and pay for it.", options: ["Yes, both", "Only a domain", "Neither"], rework: 1 },
  { id: "app.platform", type: "app", question: "Where should the app run?", why: "Each platform adds work.", options: ["Android", "iPhone", "Both", "Web only"], rework: 3 },
  { id: "video.length", type: "video", question: "How many videos, and how long is each?", why: "Length and count set the editing time.", options: [], rework: 3 },
  { id: "social.count", type: "social", question: "How many posts, and for which platforms?", why: "The count sets the work.", options: [], rework: 2 },
  { id: "other.done", type: "other", question: "What would the finished work look like?", why: "It tells us when this part is done.", options: [], rework: 2 },
];
export const decisionsFor = (type: ItemType) => DECISIONS.filter((d) => d.type === type);
/** Decisions every project needs. If the request never mentions them, they are Missing. */
export const ALWAYS_NEEDED: ItemType[] = ["content", "deadline", "approval"];
