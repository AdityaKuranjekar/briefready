import { expect, it } from "vitest";
import { answerKind } from "./answers";

it.each([
  "", "   ", "...", "?", "not sure", "Not sure yet", "maybe", "Maybe WhatsApp", "later", "will do later", "up to you",
  "you decide", "your call", "whatever", "anything", "any", "don't know", "dont know", "no idea", "TBD",
  "I'll confirm", "will let you know", "dekh lenge", "Dekhte hain", "abhi fix nahi", "abhi final nahi hai",
  "pata nahi", "baad mein", "baad me batayenge", "bataunga", "soch ke batata hoon", "shayad", "पता नहीं", "बाद में देखेंगे",
])("open: %j", (text) => expect(answerKind(text)).toBe("open"));

it.each([
  "yes", "no", "WhatsApp message", "5 pages", "No later than Friday", "Home, about and contact",
  "UPI only", "Android", "nahi chahiye", "Any orders go to WhatsApp",
])("answer: %j", (text) => expect(answerKind(text)).toBe("answer"));
