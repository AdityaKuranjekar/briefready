import type { Brief, Item, Label } from "./engine/types";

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

function included(item: Item, text: Text): string | undefined {
  if (item.place === "clear") return text(item.title);
  const condition = conditionFor(item);
  if (item.place === "clear-if" && condition) {
    return text(item.title) + " — Included as " + text(condition) + "; anything else quoted separately";
  }
  return undefined;
}

function section(title: string, format: Format): string {
  return format === "markdown" ? "## " + title : title;
}

function renderReply(brief: Brief, format: Format): string {
  const text = format === "markdown" ? markdown : plain;
  const promised = brief.items.flatMap((item) => included(item, text) ?? []);
  const pending = brief.items.filter((item) => included(item, text) === undefined);
  const lines = ["Thanks for sharing your project request.", "", section("Included", format)];
  lines.push(...(promised.length ? promised.map((item) => "- " + item) : ["Nothing to confirm yet."]));
  if (pending.length) {
    lines.push("", "Not included yet: " + pending.map((item) => text(item.title)).join(", "));
  }
  if (brief.questions.length) {
    lines.push("", section("Questions", format));
    brief.questions.slice(0, 3).forEach((question, index) => {
      const options = question.options.length ? " [" + question.options.map(text).join(" / ") + "]" : "";
      lines.push((index + 1) + ". " + text(question.question) + options);
    });
  }
  return lines.join("\n");
}

function displayLabel(item: Item): Label {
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
