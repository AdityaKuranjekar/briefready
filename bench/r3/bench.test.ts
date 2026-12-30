import { describe, expect, test } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import {
  aggregateResults,
  formatTable,
  scoreCase,
  splitCases,
  validateCases,
  wilsonInterval,
} from "./lib.mjs";

const R3_DIR = join(process.cwd(), "bench", "r3");

describe("bench/r3 dataset and split", () => {
  test("cases.json has 120 AI-labelled cases with exact-substring labels", () => {
    const raw = JSON.parse(readFileSync(join(R3_DIR, "cases.json"), "utf8"));
    expect(raw.provenance).toMatch(/AI-made/i);
    expect(raw.provenance).toMatch(/not checked/i);
    expect(raw.cases).toHaveLength(120);
    const errors = validateCases(raw);
    expect(errors).toEqual([]);

    const languages = new Set(raw.cases.map((c: { language: string }) => c.language));
    expect(languages.has("en")).toBe(true);
    expect(languages.has("hinglish")).toBe(true);

    const trades = new Set(raw.cases.map((c: { trade: string }) => c.trade));
    expect(trades.size).toBeGreaterThanOrEqual(8);

    const allTags = new Set(raw.cases.flatMap((c: { tags: string[] }) => c.tags));
    for (const required of ["clear", "vague", "contradiction", "private-data", "injection", "no-project"]) {
      expect(allTags.has(required)).toBe(true);
    }
  });

  test("splitCases splits 120 cases into 60 dev and 60 locked by fixed hash of id", () => {
    const raw = JSON.parse(readFileSync(join(R3_DIR, "cases.json"), "utf8"));
    const first = splitCases(raw.cases);
    const second = splitCases([...raw.cases].reverse());
    expect(first.dev).toHaveLength(60);
    expect(first.locked).toHaveLength(60);
    expect(first.dev.map((c: { id: string }) => c.id)).toEqual(second.dev.map((c: { id: string }) => c.id));
    expect(first.locked.map((c: { id: string }) => c.id)).toEqual(second.locked.map((c: { id: string }) => c.id));
    const overlap = first.dev.filter((c: { id: string }) => first.locked.some((l: { id: string }) => l.id === c.id));
    expect(overlap).toHaveLength(0);
  });
});

describe("bench/r3 scoring and Wilson intervals", () => {
  test("wilsonInterval returns valid 95% bounds", () => {
    const half = wilsonInterval(50, 100);
    expect(half.rate).toBeCloseTo(0.5, 4);
    expect(half.low).toBeGreaterThan(0.39);
    expect(half.low).toBeLessThan(0.41);
    expect(half.high).toBeGreaterThan(0.59);
    expect(half.high).toBeLessThan(0.61);

    const zero = wilsonInterval(0, 10);
    expect(zero.low).toBe(0);
    expect(zero.high).toBeGreaterThan(0.25);

    const empty = wilsonInterval(0, 0);
    expect(empty.rate).toBe(0);
    expect(empty.low).toBe(0);
    expect(empty.high).toBe(0);
  });

  test("scoreCase catches wrong confirmed, missed unclear, missed missing, bad quote, and leaked PII", () => {
    const testCase = {
      id: "t-1",
      trade: "web",
      language: "en",
      tags: ["vague", "private-data"],
      message: "Need a modern site by 10 May. Email me at a@example.test.",
      expected: {
        confirmed: [{ type: "deadline", quote: "by 10 May" }],
        unclear: ["modern"],
        missing: ["pages"],
        mustMask: ["a@example.test"],
      },
    };
    const fakeBrief = {
      source: testCase.message,
      items: [
        {
          id: "1",
          type: "pages",
          title: "Pages",
          label: "confirmed",
          place: "clear",
          origin: "client",
          evidence: [{ start: 0, end: 4, quote: "NOPE" }],
          vagueWords: [],
          openDecisions: [],
          reason: "",
        },
        {
          id: "2",
          type: "deadline",
          title: "Finish by 10 May",
          label: "confirmed",
          place: "clear",
          origin: "client",
          evidence: [{ start: 19, end: 28, quote: "by 10 May" }],
          vagueWords: [],
          openDecisions: [],
          reason: "",
        },
      ],
    };

    const result = scoreCase(testCase, fakeBrief, testCase.message, 1.5);
    expect(result.wrongConfirmed).toBe(1);
    expect(result.confirmedTotal).toBe(2);
    expect(result.missedUnclear).toBe(1);
    expect(result.unclearTotal).toBe(1);
    expect(result.missedMissing).toBe(1);
    expect(result.missingTotal).toBe(1);
    expect(result.badQuotes).toBe(1);
    expect(result.quotesTotal).toBe(2);
    expect(result.leakedPrivate).toBe(1);
    expect(result.privateTotal).toBe(1);

    const summary = aggregateResults([result]);
    expect(summary.overall.wrongConfirmed.k).toBe(1);
    expect(summary.byLanguage.en?.leakedPrivate.k).toBe(1);
    expect(summary.byTrade.web?.missedMissing.k).toBe(1);
    expect(formatTable(summary)).toContain("wrongConfirmed");
  });
});

describe("bench/r3 runner CLI guards", () => {
  test("refuses locked split without --locked", () => {
    let failed = false;
    try {
      execFileSync(process.execPath, [join(R3_DIR, "run.mjs"), "--mode", "rules", "--split", "locked"], {
        stdio: "pipe",
      });
    } catch (err: unknown) {
      failed = true;
      const stderr = String((err as { stderr?: Buffer }).stderr ?? "");
      expect(stderr).toMatch(/--locked/);
    }
    expect(failed).toBe(true);
  });
});
