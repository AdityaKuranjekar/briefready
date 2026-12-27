import { sentences } from "./engine/support";
import type { Brief, Item, Label } from "./engine/types";

type Format = "plain" | "markdown";
type Text = (value: string) => string;

function markdown(value: string): string {
  return value.replace(/\s*[\r\n]+\s*/g, " ").replace(/[\\\x60*_{}\[\]<>()#+.!|~>&-]/g, "\\$&");
}

/** Facts about the project, not work to promise: "I can include: Budget 5000" would read as agreeing to a price. */
const notWork = new Set<Item["type"]>(["budget", "approval", "deadline"]);

const plain: Text = (value) => value;
const groupNames: Record<Label, string> = {
  confirmed: "Confirmed",
  unclear: "Unclear",
  missing: "Missing",
};

function conditionFor(item: Item): string | undefined {
  return item.condition?.trim() || undefined;
}

/** Options are written in the client's voice; the reply is written in the user's. */
const inReply: Record<string, string> = {
  "Message on WhatsApp": "a message on WhatsApp", "Order form": "an order form", "Cart with online payment": "a cart with online payment",
  "I will send them": "you will send them", "Please make them": "I will make them",
  "Yes, I will send it": "you will send it", "No, please design one": "I will design it",
  "I confirm each one": "you confirm each one", "I do": "you decide", "I decide with others": "you decide with others",
};

function withAnswers(item: Item, title: string): string {
  const answers = (item.answers ?? []).map(({ text }) => inReply[text] ?? text);
  return answers.length ? title + ": " + answers.join("; ") : title;
}

function included(item: Item, text: Text, title = item.title): string | undefined {
  if (item.place === "clear") return text(withAnswers(item, title));
  const condition = conditionFor(item);
  if (item.place === "clear-if" && condition) {
    return text(title) + ", if " + text(condition.replace(/[.\s]+$/, "")) + ". Anything else is quoted separately.";
  }
  return undefined;
}

function section(title: string, format: Format): string {
  return format === "markdown" ? "## " + title : title;
}

function sentenceList(values: string[]): string {
  if (values.length < 2) return values.join("");
  return values.slice(0, -1).join(", ") + " and " + values[values.length - 1];
}

function clientFacingTitle(title: string): string {
  return title.replace(/^(?:I|we)\b/i, "You").replace(/^(?:my|our)\b/i, "Your");
}

const titleKey = ({ title }: Item) => clientFacingTitle(title.trim()).toLowerCase();

const lowerFirst = (title: string) => /^[A-Z][A-Z]/.test(title) ? title : title.charAt(0).toLowerCase() + title.slice(1);

/** Photos and text the client sends are the client's job, not something the user includes. */
/** "We'll send the photos", "Photos hum denge": the client's job, however the item was titled. */
const clientSends = /\b(?:we|i)(?:['’]ll| will| can| shall)\s+(?:\w+\s+)?(?:send|provide|give|share|supply|write|email)\b|\bhum\s+(?:\w+\s+)?(?:denge|dedenge|bhejenge|bhej denge)\b/iu;
const yourJob = /\b(?:your (?:job|side|work)|you(?:['’]ll| will| can| should| do| write| make| need)|aap)\b/iu;
const statedDate = new RegExp(String.raw`\b(?:by|before|on|within|after)\s+(?:the\s+)?(?:\d{1,2}(?:st|nd|rd|th)?\s+(?:of\s+)?(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{1,2}(?:st|nd|rd|th)?|\d+\s+(?:days?|weeks?|months?))(?:,?\s+\d{4})?\b`, "iu");

const thingsSent = (title: string) => lowerFirst(title.replace(/ from the client$/, "").replace(new RegExp("^" + clientSends.source.split("|\\bhum")[0] + "\\s+(?:you\\s+)?(?:(?:all|the)\\s+)*", "iu"), "").replace(/[.!\s]+$/, ""));

function suppliedByClient(item: Item): boolean {
  return item.type === "content" && (/ from the client$/.test(item.title) || clientSends.test(item.evidence[0]?.quote ?? "") && !yourJob.test(item.evidence[0]!.quote) || (item.answers ?? []).some(({ text }) => text === "I will send them"));
}

/** A date is the client's wish. The reply repeats it but never promises it. */
function wantedDate(brief: Brief): string | undefined {
  const dates = brief.items.filter((item) => item.type === "deadline" && !item.condition && (item.label === "confirmed" || item.answers?.length));
  if (dates.length !== 1) return undefined;
  const [item] = dates;
  // Two dates in one breath, or a date for paying you, is not a delivery date.
  const said = sentences(brief.source).find((part) => item!.evidence.some((quote) => quote.start < part.end && part.start < quote.end))?.quote ?? "";
  if ((said.match(new RegExp(statedDate.source, "giu")) ?? []).length > 1) return undefined;
  const answer = item!.answers?.[0]?.text;
  if (answer) return /^(?:by|before|on|in|within|after)\b/i.test(answer) ? lowerFirst(answer) : "by " + answer;
  const date = /^Finish /.test(item!.title) ? item!.title.replace(/^Finish /, "") : lowerFirst(statedDate.exec(item!.evidence[0]?.quote ?? "")?.[0] ?? "");
  if (!date) return undefined;
  const reason = new RegExp(date.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "(\\s+for\\s+(?:the|our|my)\\s+[\\p{L} ]{3,28}?)(?=[.,;!\\n]|$)", "iu").exec(said)?.[1] ?? "";
  return date + reason.replace(/\b(?:our|my)\b/i, "your");
}

const oneWordStyle = /^(?:modern|simple|clean|professional|minimal|sleek|elegant|basic)$/i;

/** "Modern" alone is not a readable heading. */
export function rowTitle({ title, type }: Item): string {
  if (type === "deadline") return title.replace(/^Finish\b/, "Wants it");
  return type === "style" && oneWordStyle.test(title) ? title + " look" : title;
}

function pendingTitle({ title, type }: Item): string {
  if (type === "style" && oneWordStyle.test(title)) {
    return "a " + title.toLowerCase() + " look";
  }
  if (type === "deadline") {
    if (/^(?:quickly|soon|asap|urgent(?:ly)?|jaldi)$/i.test(title)) return "a quick turnaround";
    if (/^Finish\b/.test(title)) return title.replace(/^Finish\b/, "delivery");
    return "the delivery date";
  }
  title = clientFacingTitle(title);
  if (/^[A-Z][A-Z]|^(?:Android|iPhone|iOS|WhatsApp|Instagram|Facebook|LinkedIn|TikTok|PayPal|Razorpay|Stripe)\b/.test(title)) {
    return title;
  }
  if (/^(?:hosting|domain|website|app|content|logo|(?:contact|order|booking|enquiry) form)$/i.test(title)) return "the " + title.toLowerCase();
  return title.charAt(0).toLowerCase() + title.slice(1);
}

function renderReply(brief: Brief, format: Format): string {
  // Not a client request: there is nothing to reply to.
  if (brief.reading && brief.reading.kind !== "request") return "";
  const text = format === "markdown" ? markdown : plain;
  const theirs = new Set<string>();
  const promised = new Set<string>();
  const promisedTitles = new Set<string>();
  for (const item of brief.items) {
    if (notWork.has(item.type)) continue;
    const title = clientFacingTitle(item.title);
    const asSite = item.type === "pages" && /\bwebsite\b/i.test(brief.source) && !/\b(?:web)?site\b/i.test(title);
    const work = included(item, text, asSite ? "A website with " + lowerFirst(title) : title);
    if (work === undefined) continue;
    if (suppliedByClient(item)) {
      theirs.add(text(item.origin === "client" && item.evidence.length ? thingsSent(item.title) : "the text and photos"));
      promisedTitles.add(titleKey(item));
      continue;
    }
    promised.add(work);
    promisedTitles.add(titleKey(item));
  }

  // The brief keeps corrected evidence. The reply only asks about decisions that still affect the work.
  const resolvedTypes = new Set(brief.items.filter((item) =>
    item.label === "confirmed" && item.openDecisions.length === 0,
  ).map(({ type }) => type));
  const superseded = new Set(brief.items.filter((item) =>
    resolvedTypes.has(item.type) && item.reason === "The client later corrected this request.",
  ).map(({ id }) => id));
  const date = wantedDate(brief);
  const open = brief.items.filter((item) =>
    item.label !== "missing" && (!notWork.has(item.type) || (item.type === "deadline" && !date)) && !superseded.has(item.id) &&
    !promisedTitles.has(titleKey(item)));

  const lines = promised.size === 1 && !/[:.\n]/.test([...promised][0]!)
    ? ["Thanks for your message! What you need, as I understand it: " + lowerFirst([...promised][0]!) + "."]
    : promised.size
    ? ["Thanks for your message! Here’s what I’ve understood so far:", ...[...promised.values()].map((item) => "- " + item)]
    : ["Thanks for your message! I’d like to understand it properly before I give you a price."];
  const sides: string[] = [];
  if (theirs.size) sides.push("You’ll send " + sentenceList([...theirs].map((what) => /^(?:the|your)\b/.test(what) ? what : "the " + what)) + ".");
  if (date) sides.push("You’d like it " + text(date) + ". I’ll confirm the date along with the price.");
  if (sides.length) lines.push("", ...sides);

  const questions = [...brief.questions, ...brief.laterQuestions]
    .filter((question) => question.itemIds.some((id) => !superseded.has(id)))
    .slice(0, Math.min(brief.questions.length, 3));
  if (questions.length) {
    lines.push("", "Before I price it, could you help me with " + ["", "one thing", "two things", "three things"][questions.length]! + "?");
    questions.forEach((question, index) => {
      const mine = brief.suggestions?.[question.id];
      lines.push((index + 1) + ". " + text(question.ask) + (mine ? " My suggestion: " + text((inReply[mine] ?? mine).replace(/[.\s]+$/, "")) + ". Does that work for you?" : ""));
    });
  }
  // Anything open that no question above covers is still said out loud, so silence never reads as agreement.
  const asked = new Set(questions.flatMap(({ itemIds }) => itemIds));
  const unasked = [...new Set(open.filter(({ id }) => !asked.has(id)).map(pendingTitle))].map(text);
  if (unasked.length) lines.push("", "We’ll also need to settle " + sentenceList(unasked) + ".");
  if (questions.length) lines.push("", "Not sure about something? Just say so.");
  return lines.join("\n");
}

export function displayLabel(item: Item): Label {
  if (item.place === "clear" && item.answers?.length) return "confirmed";
  // A stated date is confirmed even while it waits for the work it depends on.
  if (item.label === "confirmed" && item.type === "deadline" && !item.openDecisions.length && !conditionFor(item)) return "confirmed";
  if (item.label === "confirmed" && (item.place !== "clear" || conditionFor(item))) return "unclear";
  return item.label;
}

function renderBrief(brief: Brief, format: Format): string {
  const text = format === "markdown" ? markdown : plain;
  const questions = new Map([...brief.questions, ...brief.laterQuestions].map((q) => [q.id, q.question]));
  const sections: string[] = [];
  for (const label of ["confirmed", "unclear", "missing"] as const) {
    const lines = [section(groupNames[label], format)];
    const items = brief.items.filter((item) => displayLabel(item) === label);
    if (!items.length) lines.push("None.");
    for (const item of items) {
      const origin = item.origin === "user" ? " (Added by you)" : "";
      lines.push("- " + text(item.type === "deadline" ? item.title.replace(/^Finish\b/, "Client wants it") : item.title) + origin);
      if (!item.evidence.length) lines.push("  - No client quote.");
      for (const span of item.evidence) lines.push("  - “" + text(span.quote) + "”");
      for (const answer of item.answers ?? []) lines.push("  - Client's answer: " + text(answer.text));
      const condition = conditionFor(item);
      if (condition) lines.push("  - Your condition: " + text(condition));
      for (const id of item.openDecisions) {
        lines.push("  - To be confirmed: " + text(questions.get(id) ?? id));
        const mine = brief.suggestions?.[id];
        if (mine) lines.push("  - Your suggestion, not agreed yet: " + text(mine));
      }
    }
    sections.push(lines.join("\n"));
  }
  return sections.join("\n\n");
}

function renderChecklist(brief: Brief, format: Format): string {
  const text = format === "markdown" ? markdown : plain;
  const lines: string[] = [];
  const pending: string[] = [];
  const dates: string[] = [];
  for (const item of brief.items) {
    if (item.type === "budget") continue;
    // A date the client wants is not work to tick off, and nobody has agreed to it yet.
    if (item.type === "deadline" && item.label === "confirmed" && /^Finish\b/.test(item.title)) {
      dates.push("- " + text(item.title.replace(/^Finish\b/, "Client wants it")));
      continue;
    }
    const work = included(item, text);
    if (item.type === "deadline" && work !== undefined) dates.push("- " + work);
    else if (work === undefined) pending.push("- " + text(item.title));
    else lines.push((format === "markdown" ? "- [ ] " : "[ ] ") + work);
  }
  if (pending.length) {
    if (lines.length) lines.push("");
    lines.push(section("Not started until answered", format), ...pending);
  }
  if (dates.length) {
    if (lines.length) lines.push("");
    lines.push(section("Date, to agree with the price", format), ...dates);
  }
  return lines.join("\n");
}

export const replyText = (brief: Brief): string => renderReply(brief, "plain");
export const briefText = (brief: Brief): string => renderBrief(brief, "plain");
export const checklistText = (brief: Brief): string => renderChecklist(brief, "plain");

export const replyMarkdown = (brief: Brief): string => renderReply(brief, "markdown");
export const briefMarkdown = (brief: Brief): string => renderBrief(brief, "markdown");
export const checklistMarkdown = (brief: Brief): string => renderChecklist(brief, "markdown");

const monthNames = "jan feb mar apr may jun jul aug sep oct nov dec".split(" ");
const months = "jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?";
const day = "(?:0?[1-9]|[12][0-9]|3[01])";
const monthNumber = "(?:0?[1-9]|1[0-2])";
const year = "[12][0-9]{3}";
const ordinal = "(?:st|nd|rd|th)";
const currency = "₹|inr|rs\\.?|[$€£]";
const factPattern = new RegExp(
  String.raw`(?<![\p{L}\p{N}])(?:` +
  String.raw`(?<dmyDay>${day})(?:${ordinal}|\.)?[ \t]+(?<dmyMonth>${months})(?:\.?,?[ \t]+(?<dmyYear>${year}))?|` +
  String.raw`(?<mdyMonth>${months})\.?[ \t]+(?<mdyDay>${day})${ordinal}?(?:,?[ \t]+(?<mdyYear>${year}))?|` +
  String.raw`(?<isoYear>${year})-(?<isoMonth>${monthNumber})-(?<isoDay>${day})|` +
  String.raw`(?<slashDay>${day})/(?<slashMonth>${monthNumber})(?:/(?<slashYear>${year}))?|` +
  String.raw`(?:(?<prefix>${currency})[ \t]*)?(?<number>[+-]?\d+(?:,\d{2,3})*(?:\.\d+)?)(?<thousand>k)?(?<ordinal>${ordinal})?(?:[ \t]*(?<suffix>inr|rupees|rs\b))?` +
  String.raw`)(?![\p{L}\p{N}])`, "giu",
);
const listMarker = new RegExp(String.raw`^[ \t]*(?:\d+[.)]|\(\d+\))[ \t]+(?![ \t]|(?:${months})\b)`, "gim");

type Fact = { text: string; key: string; aliases?: string[]; fallback?: string };

function numberValue(text: string, thousand: boolean): string {
  const [whole, fraction = ""] = text.replaceAll(",", "").replace(/^\+/, "").split(".");
  const integral = thousand ? whole + fraction.padEnd(3, "0").slice(0, 3) : whole!;
  const decimal = (thousand ? fraction.slice(3) : fraction).replace(/0+$/, "");
  return integral.replace(/^(-?)0+(?=\d)/, "$1") + (decimal ? "." + decimal : "");
}

function facts(text: string, reply = false): Fact[] {
  const digits = text.replace(/[०-९]/g, (digit) => String(digit.charCodeAt(0) - 0x0966));
  const input = reply ? digits.replace(listMarker, (marker) => " ".repeat(marker.length)) : digits;
  return Array.from(input.matchAll(factPattern), (match) => {
    const groups = match.groups!;
    const original = text.slice(match.index, match.index + match[0].length);
    const day = groups.dmyDay ?? groups.mdyDay ?? groups.isoDay ?? groups.slashDay;
    if (day) {
      const name = groups.dmyMonth ?? groups.mdyMonth;
      const month = name ? monthNames.indexOf(name.slice(0, 3).toLowerCase()) + 1 : Number(groups.isoMonth ?? groups.slashMonth);
      const year = groups.dmyYear ?? groups.mdyYear ?? groups.isoYear ?? groups.slashYear;
      const date = `date:${month}/${Number(day)}`;
      return { text: original, key: year ? `${date}/${year}` : date, aliases: [date, `ordinal:${Number(day)}`] };
    }
    const value = numberValue(groups.number!, Boolean(groups.thousand));
    const number = `number:${value}`;
    const bare = `bare:${value}`;
    const unit = groups.prefix ?? groups.suffix;
    if (unit) {
      const symbol = /^[$€£]$/.test(unit) ? unit : "₹";
      return { text: original, key: `${symbol}${value}`, aliases: [number], fallback: bare };
    }
    if (groups.ordinal) return { text: original, key: `ordinal:${value}`, fallback: bare };
    return { text: original, key: number, aliases: [bare] };
  });
}

export function unsupportedFacts(brief: Brief & { recordedAnswers?: readonly (string | null)[] }, replyText: string): string[] {
  const sources = [brief.source, ...(brief.recordedAnswers ?? [])];
  for (const item of brief.items) {
    if (item.origin === "user" || ("renamed" in item && item.renamed === true)) sources.push(item.title);
    if (item.condition) sources.push(item.condition);
    for (const answer of item.answers ?? []) sources.push(answer.text);
  }

  const supported = new Set<string>();
  for (const source of sources) {
    if (!source) continue;
    for (const fact of facts(source)) {
      supported.add(fact.key);
      for (const alias of fact.aliases ?? []) supported.add(alias);
    }
  }
  const unsupported = new Map<string, string>();
  for (const { text, key, fallback } of facts(replyText, true)) {
    if (!supported.has(key) && !(fallback && supported.has(fallback)) && !unsupported.has(key)) {
      unsupported.set(key, text);
    }
  }
  return [...unsupported.values()];
}
