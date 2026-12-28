import { isHinglish } from "./engine/language";
import { readBack } from "./engine/readback";
import { sentences } from "./engine/support";
import type { Brief, Item, Label } from "./engine/types";
import { workMentions } from "./engine/work";

type Format = "plain" | "markdown";
type Text = (value: string) => string;

function markdown(value: string): string {
  return value.replace(/\s*[\r\n]+\s*/g, " ").replace(/[\\\x60*_{}\[\]<>()#+.!|~>&-]/g, "\\$&");
}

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

const lowerFirst = (title: string) => /^[A-Z][A-Z]/.test(title) ? title : title.charAt(0).toLowerCase() + title.slice(1);

const statedDate = new RegExp(String.raw`\b(?:by|before|on|within|after)\s+(?:the\s+)?(?:\d{1,2}(?:st|nd|rd|th)?\s+(?:of\s+)?(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{1,2}(?:st|nd|rd|th)?|\d+\s+(?:days?|weeks?|months?))(?:,?\s+\d{4})?\b`, "iu");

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

/** The date of their opening or event. It is repeated as that, never as the delivery date. */
function eventDate(brief: Brief): string | undefined {
  const theirs = /\b(shaadi|shadi|function|event)\s+(?:hai\s+)?(\d{1,2}(?:st|nd|rd|th)?\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*)/iu.exec(brief.source);
  if (theirs && isHinglish(brief.source) && !brief.items.some((item) => item.type === "deadline" && item.answers?.length)) {
    return theirs[1]!.toLowerCase() + " " + theirs[2] + " ko hai";
  }
  const found = /\b(?:(opening|launch|wedding|event|festival|exhibition|conference|function)(?:\s+day)?\s+(?:is\s+)?(?:on\s+)?|we\s+(open|launch)\s+(?:on\s+)?)(\d{1,2}(?:st|nd|rd|th)?\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*)/iu.exec(brief.source);
  if (!found || !brief.items.some((item) => item.type === "deadline" && item.label !== "missing" && !item.answers?.length)) return undefined;
  const name = found[1]?.toLowerCase() ?? (found[2]!.toLowerCase() === "open" ? "opening" : "launch");
  return "your " + name + " is on " + found[3];
}

/** Frame words for each language. Questions are already worded by the engine. */
const frames = {
  english: {
    hello: "Thanks for your message!", nothing: "Could you tell me what you need made?",
    ask: "Before I give you a price, could you tell me:", date: "I’ll confirm the date with the price.",
    // It stands alone, so it still reads right if the user leaves every question out.
    price: "I’ll send you the price next.",
    mine: (mine: string) => "My suggestion: " + mine + ". Does that work for you?", noted: "I’ve also noted: ",
  },
  hinglish: {
    hello: "Thanks for your message!", nothing: "Aapko kya banwana hai?",
    ask: "Price batane se pehle, yeh bata dijiye:", date: "Date price ke saath confirm hogi.",
    price: "Phir price batate hain.",
    mine: (mine: string) => "Mera suggestion: " + mine + ". Chalega?", noted: "Yeh bhi note kiya: ",
  },
};

/** A model's sentence is only used while the brief is still as the message left it. */
function summaryStands(brief: Brief): boolean {
  const types = new Set(brief.items.filter((item) => item.label !== "missing").map(({ type }) => type));
  return Boolean(brief.summary) && brief.items.every((item) => item.origin === "client" && !item.answers?.length && !item.condition) &&
    // "Clips for social media" names a place, not a second job.
    workMentions(brief.summary!).every(({ type, subject }) => subject || types.has(type));
}

function renderReply(brief: Brief, format: Format): string {
  // Not a client request: there is nothing to reply to.
  if (brief.reading && brief.reading.kind !== "request") return "";
  const text = format === "markdown" ? markdown : plain;
  const frame = frames[isHinglish(brief.source) ? "hinglish" : "english"];

  // The brief keeps corrected evidence. The reply only asks about decisions that still affect the work.
  const resolvedTypes = new Set(brief.items.filter((item) =>
    item.label === "confirmed" && item.openDecisions.length === 0,
  ).map(({ type }) => type));
  const superseded = new Set(brief.items.filter((item) =>
    resolvedTypes.has(item.type) && item.reason === "The client later corrected this request.",
  ).map(({ id }) => id));

  const open = [...brief.questions, ...brief.laterQuestions]
    .filter((question) => question.itemIds.some((id) => !superseded.has(id)));
  // Who approves does not change the price, so the client is not asked before one.
  const questions = open.filter(({ id }) => id !== "approval.who").slice(0, Math.min(brief.questions.length, 3));

  const date = wantedDate(brief);
  // A date the question below already quotes is not said twice.
  const event = date ? undefined : eventDate(brief);
  // A job we do not know is not read back: half a sentence would sound like a guess.
  const unknown = open.some(({ id }) => id === "open-done");
  // AI read this, but its sentence did not pass. Rules would name the wrong job, so the reply just says thanks.
  const unnamed = brief.questionWording !== undefined && !brief.summary;
  const said = summaryStands(brief) ? brief.summary! : unknown || unnamed ? "" : readBack(brief, superseded, { wanted: date, event });
  const lines = [frame.hello + (said ? " " + text(said) : questions.length ? "" : " " + frame.nothing)];
  for (const item of brief.items) {
    const condition = conditionFor(item);
    if (item.place === "clear-if" && condition) lines.push(included(item, text)!);
  }
  const noted = brief.items.filter(({ type }) => type !== "content" && type !== "deadline")
    .flatMap((item) => (item.answers ?? []).map((answer) => inReply[answer.text] ?? answer.text));
  if (noted.length) lines.push(frame.noted + text([...new Set(noted)].join("; ")) + ".");
  if (questions.length) {
    lines.push("", frame.ask);
    questions.forEach((question, index) => {
      const mine = brief.suggestions?.[question.id];
      lines.push((index + 1) + ". " + text(question.ask) + (mine ? " " + frame.mine(text((inReply[mine] ?? mine).replace(/[.\s]+$/, ""))) : ""));
    });
  }
  if (date || event) lines.push("", frame.date);
  else if (said || questions.length) lines.push("", frame.price);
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
        lines.push("  - To be confirmed: " + text(questions.get(id) ?? brief.notAsked?.[id] ?? id));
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
