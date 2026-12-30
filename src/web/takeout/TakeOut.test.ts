import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { Brief } from "../../engine/types";
import { DEFAULT_SETTINGS } from "../settings/store";
import { TakeOut } from "./TakeOut";

const brief: Brief = {
  source: "Need a simple 3-page site by Friday.",
  summary: "Three-page website.",
  items: [
    {
      id: "client-1",
      type: "pages",
      title: "3 pages",
      label: "unclear",
      place: "waiting",
      origin: "client",
      evidence: [{ start: 14, end: 25, quote: "3-page site" }],
      vagueWords: [],
      openDecisions: ["pages.list"],
      reason: "Page names are not listed.",
    },
  ],
  questions: [
    {
      id: "pages.list",
      type: "pages",
      question: "Which pages are needed?",
      ask: "Which three pages do you need?",
      why: "Sets build scope.",
      options: [],
      rework: 2,
      itemIds: ["client-1"],
    },
  ],
  laterQuestions: [],
  unused: [],
  rejected: [],
};

describe("TakeOut", () => {
  it("renders the Send or save trigger button", () => {
    const html = renderToStaticMarkup(createElement(TakeOut, { brief, settings: DEFAULT_SETTINGS }));
    expect(html).toContain("Send or save");
  });

  it("renders copy, download, WhatsApp, Gmail, mail app, Slack, and Discord when open", () => {
    const html = renderToStaticMarkup(
      createElement(TakeOut, { brief, settings: DEFAULT_SETTINGS, defaultOpen: true }),
    );
    expect(html).toContain('role="dialog"');
    expect(html).toContain("Copy");
    expect(html).toContain("Download");
    expect(html).toContain("WhatsApp");
    expect(html).toContain("Gmail");
    expect(html).toContain("Mail app");
    expect(html).toContain("Slack");
    expect(html).toContain("Discord");
    expect(html).toContain("Jira CSV");
    expect(html).toContain("Linear");
    expect(html).toContain("Notion");
  });
});
