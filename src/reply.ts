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
    return text(title) + " — Included as " + text(condition) + "; anything else quoted separately";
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

const lowerFirst = (title: string) => /^[A-Z][A-Z]/.test(title) ? title : title.charAt(0).toLowerCase() + title.slice(1);

/** Photos and text the client sends are the client's job, not something the user includes. */
function suppliedByClient(item: Item): boolean {
  return item.type === "content" && (/ from the client$/.test(item.title) || (item.answers ?? []).some(({ text }) => text === "I will send them"));
}

/** A date is the client's wish. The reply repeats it but never promises it. */
function wantedDate(brief: Brief): string | undefined {
  const dates = brief.items.filter((item) => item.type === "deadline" && !item.condition && (item.label === "confirmed" || item.answers?.length));
  if (dates.length !== 1) return undefined;
  const [item] = dates;
  const answer = item!.answers?.[0]?.text;
  if (answer) return /^(?:by|before|on|in|within|after)\b/i.test(answer) ? lowerFirst(answer) : "by " + answer;
  return /^Finish /.test(item!.title) ? item!.title.replace(/^Finish /, "") : undefined;
}

const oneWordStyle = /^(?:modern|simple|clean|professional|minimal|sleek|elegant|basic)$/i;

/** "Modern" alone is not a readable heading. */
export function rowTitle({ title, type }: Item): string {
  return type === "style" && oneWordStyle.test(title) ? title + " look" : title;
}

function pendingTitle({ title, type }: Item): string {
  if (type === "style" && oneWordStyle.test(title)) {
    return "a " + title.toLowerCase() + " look";
  }
  if (type === "deadline") {
    if (/^(?:quickly|soon|asap|urgent(?:ly)?|jaldi)$/i.test(title)) return "a quick turnaround";
    if (/^Finish\b/.test(title)) return title.replace(/^Finish\b/, "delivery");
  }
  title = clientFacingTitle(title);
  if (/^[A-Z][A-Z]|^(?:Android|iPhone|iOS|WhatsApp|Instagram|Facebook|LinkedIn|TikTok|PayPal|Razorpay|Stripe)\b/.test(title)) {
    return title;
  }
  return title.charAt(0).toLowerCase() + title.slice(1);
}

function renderReply(brief: Brief, format: Format): string {
  const text = format === "markdown" ? markdown : plain;
  const theirs = new Set<string>();
  const promised = new Set<string>();
  const promisedTitles = new Set<string>();
  for (const item of brief.items) {
    if (notWork.has(item.type)) continue;
    const work = included(item, text, clientFacingTitle(item.title));
    if (work === undefined) continue;
    if (suppliedByClient(item)) {
      theirs.add(text(item.origin === "client" && item.evidence.length ? lowerFirst(item.title.replace(/ from the client$/, "")) : "the text and photos"));
      promisedTitles.add(item.title.trim().toLowerCase());
      continue;
    }
    promised.add(work);
    promisedTitles.add(item.title.trim().toLowerCase());
  }

  // The brief keeps corrected evidence. The reply only asks about decisions that still affect the work.
  const resolvedTypes = new Set(brief.items.filter((item) =>
    item.label === "confirmed" && item.openDecisions.length === 0,
  ).map(({ type }) => type));
  const superseded = new Set(brief.items.filter((item) =>
    resolvedTypes.has(item.type) && item.reason === "The client later corrected this request.",
  ).map(({ id }) => id));
  const date = wantedDate(brief);
  const pending = new Set(brief.items.filter((item) =>
    item.label !== "missing" && (!notWork.has(item.type) || (item.type === "deadline" && !date)) && !superseded.has(item.id) &&
    !promisedTitles.has(item.title.trim().toLowerCase()),
  ).map(pendingTitle));

  const lines = promised.size
    ? ["Thanks for your message! This part is clear to me:", ...[...promised.values()].map((item) => "- " + item)]
    : ["Thanks for your message! I want to be sure I understand before I give you a price."];
  const sides: string[] = [];
  if (theirs.size) sides.push("You will send " + sentenceList([...theirs]) + ".");
  if (date) sides.push("You would like it " + text(date) + ". I will confirm the date with the price.");
  if (sides.length) lines.push("", ...sides);

  const questions = [...brief.questions, ...brief.laterQuestions]
    .filter((question) => question.itemIds.some((id) => !superseded.has(id)))
    .slice(0, Math.min(brief.questions.length, 3));
  if (questions.length) {
    const count = ["", "One quick question", "Two quick questions", "Three quick questions"][questions.length]!;
    const open = [...pending].map(text);
    lines.push("", ...(open.length ? ["Still open before I can price it: " + sentenceList(open) + "."] : []), count + ":");
    questions.forEach((question, index) => {
      const options = question.options.length ? " (" + [...question.options.map(text), "something else", "not sure"].join(" / ") + ")" : "";
      lines.push((index + 1) + ". " + text(question.question) + options);
    });
  }
  return lines.join("\n");
}

export function displayLabel(item: Item): Label {
  if (item.place === "clear" && item.answers?.length) return "confirmed";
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
      lines.push("- " + text(item.title) + origin);
      if (!item.evidence.length) lines.push("  - No client quote.");
      for (const span of item.evidence) lines.push("  - “" + text(span.quote) + "”");
      for (const answer of item.answers ?? []) lines.push("  - Client's answer: " + text(answer.text));
      const condition = conditionFor(item);
      if (condition) lines.push("  - Your condition: " + text(condition));
      for (const id of item.openDecisions) {
        lines.push("  - To be confirmed: " + text(questions.get(id) ?? id));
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
  for (const item of brief.items) {
    if (item.type === "budget") continue;
    const work = included(item, text);
    if (work === undefined) pending.push("- " + text(item.title));
    else lines.push((format === "markdown" ? "- [ ] " : "[ ] ") + work);
  }
  if (pending.length) {
    if (lines.length) lines.push("");
    lines.push(section("Not started until answered", format), ...pending);
  }
  return lines.join("\n");
}

export const replyText = (brief: Brief): string => renderReply(brief, "plain");
export const briefText = (brief: Brief): string => renderBrief(brief, "plain");
export const checklistText = (brief: Brief): string => renderChecklist(brief, "plain");

export const replyMarkdown = (brief: Brief): string => renderReply(brief, "markdown");
export const briefMarkdown = (brief: Brief): string => renderBrief(brief, "markdown");
export const checklistMarkdown = (brief: Brief): string => renderChecklist(brief, "markdown");
