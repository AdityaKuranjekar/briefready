import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { Brief } from "../../engine/types";
import { mask } from "../../privacy/mask";
import { collectPhrases, problemMessage, questionForPhrase, Readers, ReadersView, requestReaders } from "./Readers";

const sampleBrief: Brief = {
  source: "We need a modern website with fast checkout. Call me at 9876543210.",
  items: [
    {
      id: "i1",
      type: "style",
      title: "Modern look",
      label: "unclear",
      place: "waiting",
      origin: "client",
      evidence: [{ start: 10, end: 24, quote: "modern website" }],
      vagueWords: [{ start: 10, end: 16, quote: "modern" }],
      openDecisions: ["style.feel"],
      reason: "Modern can mean different styles.",
    },
    {
      id: "i2",
      type: "payments",
      title: "Fast checkout",
      label: "unclear",
      place: "waiting",
      origin: "client",
      evidence: [{ start: 30, end: 43, quote: "fast checkout" }],
      vagueWords: [{ start: 30, end: 34, quote: "fast" }],
      openDecisions: ["payments.how"],
      reason: "Checkout needs payment details.",
    },
  ],
  questions: [
    {
      id: "style.feel",
      type: "style",
      question: "What style should the site have?",
      ask: "Which two sites have the look you want?",
      why: "Modern means different things.",
      options: ["Minimal", "Bold"],
      rework: 2,
      itemIds: ["i1"],
    },
  ],
  laterQuestions: [
    {
      id: "payments.how",
      type: "payments",
      question: "How will people pay?",
      ask: "Should checkout support UPI, cards, or cash on delivery?",
      why: "Payment setup changes scope.",
      options: ["UPI", "Cards"],
      rework: 3,
      itemIds: ["i2"],
    },
  ],
  unused: [],
  rejected: [],
};

describe("collectPhrases and questionForPhrase", () => {
  it("collects up to 4 phrases present in the masked message and never includes raw private details", () => {
    const masked = mask(sampleBrief.source);
    const phrases = collectPhrases(sampleBrief, masked.text);
    expect(phrases).toEqual(["modern website", "fast checkout"]);
    expect(phrases.join(" ")).not.toContain("9876543210");
  });

  it("caps phrases at 4", () => {
    const source = "p1 p2 p3 p4 p5";
    const brief: Brief = {
      ...sampleBrief,
      source,
      items: ["p1", "p2", "p3", "p4", "p5"].map((quote, idx) => ({
        id: `i${idx}`,
        type: "pages",
        title: quote,
        label: "unclear",
        place: "waiting",
        origin: "client",
        evidence: [{ start: idx * 3, end: idx * 3 + 2, quote }],
        vagueWords: [],
        openDecisions: [],
        reason: "r",
      })),
    };
    expect(collectPhrases(brief, source)).toHaveLength(4);
  });

  it("finds the matching question from the brief or falls back to a plain question", () => {
    expect(questionForPhrase(sampleBrief, "modern website")).toBe("Which two sites have the look you want?");
    expect(questionForPhrase(sampleBrief, "fast checkout")).toBe("Should checkout support UPI, cards, or cash on delivery?");
    expect(questionForPhrase(sampleBrief, "something else")).toContain("something else");
  });
});

describe("requestReaders", () => {
  it("posts masked text and phrases to /api/readers and returns unclear items", async () => {
    const calls: { url: string; init?: RequestInit }[] = [];
    const fetchMock = vi.fn(async (url: string | URL, init?: RequestInit) => {
      calls.push({ url: String(url), init });
      return Response.json({
        mode: "ai",
        unclear: [{
          quote: "modern website",
          readings: {
            designer: "Minimal layout with large photos",
            developer: "React app with dark mode toggle",
            client: "Clean site that works on phones",
            tester: "Fast load time under two seconds",
          },
        }],
      });
    });

    const outcome = await requestReaders(sampleBrief, fetchMock);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe("/api/readers");
    expect(calls[0]!.init?.method).toBe("POST");
    const sent = JSON.parse(String(calls[0]!.init?.body)) as { text: string; phrases: string[] };
    expect(sent.text).toContain("[PHONE_1]");
    expect(sent.text).not.toContain("9876543210");
    expect(sent.phrases).toEqual(["modern website", "fast checkout"]);

    expect(outcome.kind).toBe("ok");
    if (outcome.kind === "ok") {
      expect(outcome.items).toHaveLength(1);
      expect(outcome.items[0]!.quote).toBe("modern website");
      expect(outcome.items[0]!.question).toBe("Which two sites have the look you want?");
    }
  });

  it("handles limits, AI off, and offline in plain words", async () => {
    const limited = await requestReaders(sampleBrief, async () =>
      Response.json({ error: "visitor-minute-limit" }, { status: 429 }));
    expect(limited).toEqual({ kind: "error", message: problemMessage("visitor-minute-limit", 429) });
    expect(limited.kind === "error" && limited.message.toLowerCase()).toContain("minute");

    const aiOff = await requestReaders(sampleBrief, async () =>
      Response.json({ unclear: [], mode: "rules", problem: "ai-off" }, { status: 200 }));
    expect(aiOff).toEqual({ kind: "error", message: problemMessage("ai-off", 200) });
    expect(aiOff.kind === "error" && aiOff.message.toLowerCase()).toContain("off");

    const offline = await requestReaders(sampleBrief, async () => {
      throw new TypeError("Failed to fetch");
    });
    expect(offline).toEqual({ kind: "error", message: problemMessage("offline", 0) });
    expect(offline.kind === "error" && offline.message.toLowerCase()).toContain("offline");
  });
});

describe("Readers UI", () => {
  it("renders the button 'See how four people read it'", () => {
    const html = renderToStaticMarkup(h(Readers, { brief: sampleBrief }));
    expect(html).toContain("See how four people read it");
  });

  it("renders loading, error, and unclear readings with the one question to ask", () => {
    const loadingHtml = renderToStaticMarkup(h(ReadersView, {
      status: "loading", items: [], error: "", canCheck: true, onCheck: () => {},
    }));
    expect(loadingHtml).toContain("Reading");

    const errorHtml = renderToStaticMarkup(h(ReadersView, {
      status: "error", items: [], error: "AI is switched off right now.", canCheck: true, onCheck: () => {},
    }));
    expect(errorHtml).toContain("AI is switched off right now.");

    const okHtml = renderToStaticMarkup(h(ReadersView, {
      status: "done",
      items: [{
        quote: "modern website",
        readings: {
          designer: "Minimal layout with large photos",
          developer: "React app with dark mode toggle",
          client: "Clean site that works on phones",
          tester: "Fast load time under two seconds",
        },
        question: "Which two sites have the look you want?",
      }],
      error: "",
      canCheck: true,
      onCheck: () => {},
    }));
    for (const expected of [
      "modern website",
      "Designer", "Minimal layout with large photos",
      "Developer", "React app with dark mode toggle",
      "Client", "Clean site that works on phones",
      "Tester", "Fast load time under two seconds",
      "Question to ask", "Which two sites have the look you want?",
    ]) {
      expect(okHtml).toContain(expected);
    }
  });
});
