import { spanAt, split } from "./text";
import type { CheckKind, ReplyCheck } from "./types";

// No "u" flag on purpose: with "i" it makes these patterns ten times slower, and none of them needs it.
const notes: Record<CheckKind, string> = {
  price: "This names a price.",
  date: "This promises a date.",
  unlimited: "This promises free or unlimited work.",
  accept: "This accepts the job before the details are agreed.",
};

const money = /(?:(?:₹|\$|€|£|\b(?:rs\.?|inr|usd))\s?\d[\d,]*(?:\.\d+)?(?:\s?(?:k|lakhs?|thousand)\b)?(?:\/-)?|\b\d[\d,]{0,12}(?:\.\d+)?\s?(?:k\s)?(?:rupees\b|rs\b|inr\b|usd\b|dollars?\b|\/-)|\b\d{1,4}\s?(?:hazaar|hazar)\b|\b\d{1,4}(?:\.\d+)?k\b(?!\s?(?:video|resolution|footage|followers|users|views)))/gi;
const priceTalk = /\b(?:price|cost|costs|charges?|quote|fees?|rate|total|budget|lagenge|lagega|lagegi|paise)\b/i;
const bareAmount = /(?<![\d,./-])(?:\d{1,3}(?:,\d{2,3})+|\d{3,7})(?![\d,]|\s?(?:px|pixels?|x\s?\d|by\s+\d|users|people|words|products|items|pages)\b)/g;
/** "Price is 90": a small figure counts only when a price word points straight at it. */
const statedPrice = /(?<=\b(?:price|cost|fees?|rate|total|quote|charges?)\s{0,3}(?:is|will be|would be|comes to|:|=)\s{0,3})\d[\d,]*(?![\d,]|\s?(?:pages?|reels?|videos?|seconds?|minutes?|days?|weeks?|items?|products?|posts?|words|px|pixels?)\b)/gi;
const theirWords = /\byour budget\b|\byou(?:['’]ve)? (?:mentioned|said|shared)\b|\byou have a budget\b/i;
const agreeing = /\b(?:works|fine|ok(?:ay)?|agreed|done|deal|can do)\b/i;

const day = "(?:[0-3]?\\d)(?:st|nd|rd|th)?";
const month = "(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
const count = "(?:\\d{1,3}|a|one|two|three|four|five|six|seven|eight|nine|ten|a couple of|a few)";
export const datePattern = new RegExp(
  "(?:\\b(?:by|before|on|within|in|from)\\s+(?:the\\s+)?)?\\b(?:" +
  `${day}\\s+(?:of\\s+)?${month}|${month}\\s+${day}|\\d{1,2}/\\d{1,2}(?:/\\d{2,4})?|` +
  "(?:next |this |coming )?(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)(?:\\s+tak)?|today|tonight|tomorrow|" +
  "(?:next|this) (?:week|month)|(?:the )?(?:end of (?:the )?(?:day|week|month)|weekend)|" +
  `${count}[ -](?:hours?|days?|weeks?|months?|din|hafte|hafton|mahine)(?:\\s+mein)?|` +
  "(?:aaj|kal|parso)(?:\\s+tak)?)\\b", "gi");
const promising = /\b(?:i|we)(?:['’]ll| will| can| shall| am going to| are going to)\b.{0,60}?\b(?:deliver|send|share|finish|complete|give|hand|launch|have|get|do|submit|start|make|build|design)\b|\bwill be (?:ready|done|finished|delivered|live|complete|with you)\b|\byou(?:['’]ll| will| can) (?:have|get|receive)\b|\b(?:de|bhej|kar)\s?(?:dunga|doonga|dungi|denge)\b|\b(?:ho|mil) ja(?:yega|yegi|yenge)\b|\b(?:doable|is fine|is possible|works for me|no problem|not a problem|guaranteed?|i promise)\b|\bdelivery\s*:|\b(?:delivery|it|this|the (?:work|job|project)) (?:will )?takes?\b|\bit is\s*[.!]*$/i;
const holdingBack = /\b(?:confirm|check|can(?:['’]?t|not)|won['’]t|will not|not sure|not promise|unable|let you know|once (?:we|you|i)|depends|after we|if)\b/i;
const sendingPaperwork = /\b(?:send|share|give)\b.{0,40}?\b(?:quote|price|estimate|questions?|proposal|reply|update)\b/i;

const unlimited = /\bunlimited\s+(?:free\s+)?(?:revisions?|changes?|edits?|support|maintenance|updates?|rework|iterations?|corrections?|redesigns?)\b|\bas many (?:revisions?|changes?|edits?|times)(?: as you (?:like|want|need|wish))?\b|\bany number of (?:revisions?|changes?|edits?)\b|\bfor free\b|\bfree of (?:cost|charge)\b|\bat no (?:extra |additional )?(?:cost|charge)\b|\bno (?:extra|additional) (?:cost|charge)\b|\bfree (?:revisions?|changes?|edits?|support|maintenance|hosting|updates?)\b|\bfree mein\b|\bmuft\b|\bjitn[ei] (?:baar |changes? )?chahiye\b/gi;
const negated = /\b(?:not|no|never|without|can['’]?t|cannot|don['’]t|doesn['’]t|won['’]t|isn['’]t|nahi)\b/i;

const accepting = /\b(?:i|we) (?:can|will|shall) (?:definitely |surely |easily |absolutely |certainly )?(?:(?:do|build|make|handle|take|design) (?:it|this|that)|(?:do|handle|take) the (?:job|project|work))\b|\b(?:i|we)['’]ll (?:do|build|take|handle) (?:it|this|that)\b|\bconsider it done\b|\bcount me in\b|\bi accept\b|\bi['’]?m on it\b|\bit['’]s a deal\b|\b(?:ho ja(?:yega|yegi)|kar (?:dunga|doonga|dungi|denge))\b/gi;
const conditional = /\b(?:once|if|after|before|can['’]?t|cannot|not|depends|nahi)\b/i;

/** Warnings to show before the user copies a reply. */
export function replyChecks(reply: string, message: string): ReplyCheck[] {
  const found: ReplyCheck[] = [];
  const said = message.replaceAll(",", "");
  const add = (kind: CheckKind, start: number, end: number) =>
    found.push({ kind, note: notes[kind], ...spanAt(reply, start, end) });

  for (const sentence of split(reply, /\r?\n|(?<!\b[Rr]s\.)(?<=[.!?।])\s+/g)) {
    const question = /\?\s*$/u.test(sentence.quote);
    for (const clause of split(sentence.quote, /;|,?\s+(?:but|however|lekin|magar)\b|,\s+(?=(?:I|we)\b)/gi)) {
      const text = clause.quote;
      const at = sentence.start + clause.start;

      if (!(theirWords.test(text) && !agreeing.test(text))) {
        const amounts = [...text.matchAll(money)];
        if (!amounts.length && priceTalk.test(text)) amounts.push(...text.matchAll(bareAmount));
        if (!amounts.length) amounts.push(...text.matchAll(statedPrice));
        for (const match of amounts) add("price", at + match.index, at + match.index + match[0].length);
      } else {
        // Repeating their own figure is fine. A figure they never gave is still a price.
        for (const match of text.matchAll(money)) {
          if (!said.includes(match[0].replace(/[^\d.]/g, "").replace(/^\.|\.$/g, ""))) add("price", at + match.index, at + match.index + match[0].length);
        }
      }
      for (const match of text.matchAll(unlimited)) {
        if (!negated.test(text.slice(Math.max(0, match.index - 50), match.index))) add("unlimited", at + match.index, at + match.index + match[0].length);
      }
      if (question) continue;
      if (promising.test(text) && !holdingBack.test(text) && !sendingPaperwork.test(text)) {
        for (const match of text.matchAll(datePattern)) add("date", at + match.index, at + match.index + match[0].length);
      }
      if (!conditional.test(text)) {
        for (const match of text.matchAll(accepting)) add("accept", at + match.index, at + match.index + match[0].length);
      }
    }
  }
  return found.sort((a, b) => a.start - b.start || a.end - b.end);
}
