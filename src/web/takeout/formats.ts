import type { Brief, Item, Label } from "../../engine/types";
import { briefMarkdown, checklistMarkdown, displayLabel, replyText, rowTitle } from "../../reply";

export type TakeOutFormat = "whatsapp" | "email" | "markdown" | "jira" | "linear" | "notion";

const STATUS_WORD: Record<Label, string> = {
  confirmed: "Confirmed",
  unclear: "Unclear",
  missing: "Missing",
};

function oneLine(value: string): string {
  return value.replace(/[\r\n]+/g, " ").replace(/\s+/g, " ").trim();
}

export function briefTitle(brief: Brief): string {
  if (brief.summary?.trim()) {
    return oneLine(brief.summary).replace(/\.$/, "").slice(0, 90);
  }
  const first = brief.items.find((item) => item.label !== "missing") ?? brief.items[0];
  return first ? oneLine(rowTitle(first)).slice(0, 90) : "Project brief";
}

export function toWhatsApp(brief: Brief): string {
  const title = briefTitle(brief).replaceAll("*", "");
  const open = brief.questions;
  if (!open.length) {
    return `Hi! Thanks for sending the details for *${title}*. Everything looks clear. I will send the price and timeline next.`;
  }
  const lines = [
    `Hi! Thanks for sending the details for *${title}*.`,
    "Before I share a price and timeline, could you confirm:",
    "",
    ...open.map((q, index) => `${index + 1}. ${oneLine(q.ask)}`),
    "",
    "Once you confirm, I will send the quote.",
  ];
  return lines.join("\n");
}

export function toEmail(brief: Brief, signature = "Best,"): { subject: string; body: string; text: string } {
  const title = briefTitle(brief);
  const sig = signature.trim() || "Best,";
  const open = brief.questions;
  const subject = open.length
    ? `Quick questions before quoting: ${title}`
    : `Scope summary: ${title}`;
  const reply = replyText(brief).trim();
  const bodyLines = open.length
    ? [
        "Hi,",
        "",
        reply || `Thanks for sending the details for ${title}. Could you confirm these points before I quote?`,
        ...(reply ? [] : ["", ...open.map((q, index) => `${index + 1}. ${oneLine(q.ask)}`)]),
        "",
        sig,
      ]
    : [
        "Hi,",
        "",
        reply || `Thanks for sending the details for ${title}. Everything is clear and I will follow up with the quote next.`,
        "",
        sig,
      ];
  const body = bodyLines.join("\n");
  return { subject, body, text: `Subject: ${subject}\n\n${body}` };
}

export function toMarkdown(brief: Brief): string {
  const title = briefTitle(brief);
  const parts = [`# ${title}`, briefMarkdown(brief)];
  const checklist = checklistMarkdown(brief);
  if (checklist) parts.push(`## Checklist\n${checklist}`);
  return parts.join("\n\n");
}

const FORMULA_START = /^(?:[\t\r]|[\t\r\n ]*[=+\-@])/;

/** Escapes one CSV cell and blocks spreadsheet formula injection. */
export function csvCell(value: string): string {
  const safe = FORMULA_START.test(value) ? "'" + value : value;
  if (/[",\r\n\t]/.test(safe)) {
    return `"${safe.replaceAll('"', '""')}"`;
  }
  return safe;
}

function itemDescription(item: Item): string {
  const bits: string[] = [];
  if (item.evidence.length) bits.push(`Quote: ${item.evidence.map((e) => oneLine(e.quote)).join(" | ")}`);
  if (item.answers?.length) bits.push(`Answer: ${item.answers.map((a) => oneLine(a.text)).join("; ")}`);
  if (item.condition?.trim()) bits.push(`Condition: ${oneLine(item.condition)}`);
  if (item.reason.trim()) bits.push(oneLine(item.reason));
  return bits.join(" - ");
}

export function toJiraCsv(brief: Brief): string {
  const rows: string[][] = [["Summary", "Issue Type", "Status", "Description"]];
  for (const item of brief.items) {
    const status = STATUS_WORD[displayLabel(item)];
    rows.push([oneLine(rowTitle(item)), "Task", status, itemDescription(item)]);
  }
  for (const q of [...brief.questions, ...brief.laterQuestions]) {
    rows.push([oneLine(q.ask), "Question", "Open", oneLine(q.why)]);
  }
  return rows.map((row) => row.map(csvCell).join(",")).join("\n");
}

export function toLinearMarkdown(brief: Brief): string {
  const title = briefTitle(brief);
  const lines: string[] = [`# ${title}`, "", "## Scope", ""];
  for (const item of brief.items) {
    const label = displayLabel(item);
    const mark = label === "confirmed" ? "x" : " ";
    lines.push(`- [${mark}] ${oneLine(rowTitle(item))} (${STATUS_WORD[label]})`);
  }
  const open = [...brief.questions, ...brief.laterQuestions];
  if (open.length) {
    lines.push("", "## Open questions", "");
    for (const q of open) {
      lines.push(`- [ ] ${oneLine(q.ask)}`);
    }
  }
  return lines.join("\n");
}

export function toNotionMarkdown(brief: Brief): string {
  const title = briefTitle(brief);
  const confirmed = brief.items.filter((item) => displayLabel(item) === "confirmed").length;
  const openCount = brief.questions.length + brief.laterQuestions.length;
  const lines: string[] = [
    `# ${title}`,
    "",
    "| Field | Value |",
    "| --- | --- |",
    `| Confirmed items | ${confirmed} of ${brief.items.length} |`,
    `| Open questions | ${openCount} |`,
    "",
    "## Items",
    "",
  ];
  for (const item of brief.items) {
    const label = displayLabel(item);
    const mark = label === "confirmed" ? "x" : " ";
    lines.push(`- [${mark}] ${oneLine(rowTitle(item))} (${STATUS_WORD[label]})`);
    for (const span of item.evidence) {
      lines.push(`  - Quote: "${oneLine(span.quote)}"`);
    }
  }
  if (openCount) {
    lines.push("", "## Open questions", "");
    for (const q of [...brief.questions, ...brief.laterQuestions]) {
      lines.push(`- [ ] ${oneLine(q.ask)}`);
    }
  }
  return lines.join("\n");
}

export function formatFor(
  brief: Brief,
  format: TakeOutFormat,
  signature?: string,
): { content: string; filename: string; mime: string } {
  switch (format) {
    case "whatsapp":
      return { content: toWhatsApp(brief), filename: "brief-whatsapp.txt", mime: "text/plain;charset=utf-8" };
    case "email":
      return { content: toEmail(brief, signature).text, filename: "brief-email.txt", mime: "text/plain;charset=utf-8" };
    case "markdown":
      return { content: toMarkdown(brief), filename: "brief.md", mime: "text/markdown;charset=utf-8" };
    case "jira":
      return { content: toJiraCsv(brief), filename: "brief-jira.csv", mime: "text/csv;charset=utf-8" };
    case "linear":
      return { content: toLinearMarkdown(brief), filename: "brief-linear.md", mime: "text/markdown;charset=utf-8" };
    case "notion":
      return { content: toNotionMarkdown(brief), filename: "brief-notion.md", mime: "text/markdown;charset=utf-8" };
  }
}

export function whatsAppUrl(text: string, phone = "", countryCode = ""): string {
  let digits = phone.replace(/\D/g, "");
  const code = countryCode.replace(/\D/g, "");
  if (digits.length === 10 && code) digits = `${code}${digits}`;
  const target = digits ? `https://wa.me/${digits}` : "https://wa.me/";
  return `${target}?text=${encodeURIComponent(text)}`;
}

export function gmailUrl(subject: string, body: string, to = ""): string {
  const params = new URLSearchParams({ view: "cm", fs: "1", su: subject, body });
  const trimmed = to.trim();
  if (trimmed) params.set("to", trimmed);
  return `https://mail.google.com/mail/?${params.toString().replaceAll("+", "%20")}`;
}

export function mailtoUrl(subject: string, body: string, to = ""): string {
  const trimmed = to.trim();
  const recipient = trimmed
    ? trimmed.split("@").map((part) => encodeURIComponent(part)).join("@")
    : "";
  return `mailto:${recipient}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
