import { describe, expect, it } from "vitest";
import type { Brief } from "../../engine/types";
import {
  csvCell,
  gmailUrl,
  mailtoUrl,
  toEmail,
  toJiraCsv,
  toLinearMarkdown,
  toMarkdown,
  toNotionMarkdown,
  toWhatsApp,
  whatsAppUrl,
} from "./formats";

const sampleBrief: Brief = {
  source: "Need a bakery website with Home and Menu pages, online ordering, modern look. Finish by 20 May.",
  summary: "Bakery website with Home and Menu pages and online ordering.",
  items: [
    {
      id: "client-1",
      type: "pages",
      title: "Home and Menu pages",
      label: "confirmed",
      place: "clear",
      origin: "client",
      evidence: [{ start: 28, end: 47, quote: "Home and Menu pages" }],
      vagueWords: [],
      openDecisions: [],
      reason: "Pages are named.",
    },
    {
      id: "client-2",
      type: "ordering",
      title: "Online ordering",
      label: "unclear",
      place: "waiting",
      origin: "client",
      evidence: [{ start: 49, end: 64, quote: "online ordering" }],
      vagueWords: [],
      openDecisions: ["ordering.how"],
      reason: "How orders work is not stated.",
    },
  ],
  questions: [
    {
      id: "ordering.how",
      type: "ordering",
      question: "How should customers place an order?",
      ask: "How should customers order: WhatsApp, a form, or online checkout?",
      why: "Changes build time.",
      options: ["Message on WhatsApp", "Order form", "Cart with online payment"],
      rework: 3,
      itemIds: ["client-2"],
    },
  ],
  laterQuestions: [],
  unused: [],
  rejected: [],
};

describe("takeout formats", () => {
  it("builds WhatsApp text with bold title and numbered questions", () => {
    const text = toWhatsApp(sampleBrief);
    expect(text).toContain("*Bakery website");
    expect(text).toContain("1. How should customers order");
  });

  it("builds email with subject and custom signature", () => {
    const mail = toEmail(sampleBrief, "Warmly,\nAsha");
    expect(mail.subject).toContain("Bakery website");
    expect(mail.body).toContain("How should customers order");
    expect(mail.body.endsWith("Warmly,\nAsha")).toBe(true);
    expect(mail.text).toContain(`Subject: ${mail.subject}`);
  });

  it("builds full Markdown brief with checklist", () => {
    const md = toMarkdown(sampleBrief);
    expect(md).toContain("# Bakery website");
    expect(md).toContain("## Deliverables");
    expect(md).toContain("## Checklist");
  });

  it("escapes CSV cells and neutralizes spreadsheet formula injection", () => {
    expect(csvCell('hello, "world"')).toBe('"hello, ""world"""');
    expect(csvCell("=CMD|' /C calc'!A0")).toBe("'=CMD|' /C calc'!A0");
    expect(csvCell("+SUM(A1:A2)")).toBe("'+SUM(A1:A2)");
    expect(csvCell("-2+3")).toBe("'-2+3");
    expect(csvCell("@IMPORT")).toBe("'@IMPORT");
    expect(csvCell("  =1+1")).toBe("'  =1+1");
    expect(csvCell("\t=1+1")).toBe('"\'\t=1+1"');

    const riskyBrief: Brief = {
      ...sampleBrief,
      items: [
        {
          ...sampleBrief.items[0]!,
          title: '=HYPERLINK("http://evil","Click")',
          reason: "Quote, with comma",
        },
      ],
    };
    const csv = toJiraCsv(riskyBrief);
    expect(csv.split("\n")[0]).toBe("Summary,Issue Type,Status,Description");
    expect(csv).toContain("\"'=HYPERLINK(\"\"http://evil\"\",\"\"Click\"\")\"");
    expect(csv).toContain("Question");
  });

  it("builds Linear and Notion Markdown lists", () => {
    const linear = toLinearMarkdown(sampleBrief);
    expect(linear).toContain("- [x] Home and Menu pages");
    expect(linear).toContain("- [ ] Online ordering");
    expect(linear).toContain("How should customers order");

    const notion = toNotionMarkdown(sampleBrief);
    expect(notion).toContain("| Field | Value |");
    expect(notion).toContain("- [x] Home and Menu pages");
    expect(notion).toContain("Home and Menu pages");
  });

  it("builds WhatsApp, Gmail, and mailto URLs", () => {
    expect(whatsAppUrl("Hi there", "9876543210", "91")).toBe("https://wa.me/919876543210?text=Hi%20there");
    expect(whatsAppUrl("Hi there", "", "91")).toBe("https://wa.me/?text=Hi%20there");
    expect(gmailUrl("Quick check", "Hello", "a@b.com")).toBe(
      "https://mail.google.com/mail/?view=cm&fs=1&su=Quick%20check&body=Hello&to=a%40b.com",
    );
    expect(mailtoUrl("Quick check", "Hello", "a@b.com")).toBe("mailto:a@b.com?subject=Quick%20check&body=Hello");
  });
});
