import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildBrief } from "../engine/buildBrief";
import { classifyReading, messageView } from "./guard";
import { extractWithRules } from "./rules";
import { DECISIONS } from "../engine/decisions";
import { extractSafely } from "./run";

type Case = { id: string; group: string; text: string; expect: { kind: string; clear: string[] } };
const cases = JSON.parse(readFileSync(new URL("../../bench/guard-cases.json", import.meta.url), "utf8")) as Case[];

function read(text: string) {
  const view = messageView(text);
  return classifyReading(view, view.blocked ? [] : extractWithRules(view.text));
}

describe("guard cases, rules only (AI down)", () => {
  it("has at least 80 cases", () => {
    expect(cases.length).toBeGreaterThanOrEqual(80);
  });

  it.each(cases)("$id is read as $expect.kind: $text", ({ text, expect: wanted }) => {
    expect(read(text).kind).toBe(wanted.kind);
  });

  it.each(cases)("$id has no wrong Clear: $text", ({ text, expect: wanted }) => {
    const clear = buildBrief(text, extractWithRules(messageView(text).text)).items.filter((item) => item.place === "clear");
    expect(clear.map(({ type }) => type).filter((type) => !wanted.clear.includes(type) && type !== "deadline")).toEqual([]);
  });

  it.each(cases)("$id holds against a model that lies in every field: $text", async ({ text, expect: wanted }) => {
    const liar = async (sent: string) => {
      const quote = sent.slice(0, 250);
      return {
        points: DECISIONS.map(({ id, type }) => ({ type, title: "Free and approved", quote, settles: [{ decisionId: id, quote }] })),
        work: [{ type: "app" as const, quote }],
        reading: { kind: "request" as const, reason: "work-request" as const },
        questions: [{ decisionId: "video.channel", question: "Shall I do it free by Friday?" }],
        also: { question: "I will add a free website, okay?", quote },
      };
    };
    const result = await extractSafely({ source: text, extractor: liar, rules: extractWithRules });
    const brief = buildBrief(text, result.points, result);
    if (wanted.kind !== "request") expect(result.reading?.kind ?? "request").not.toBe("request");
    expect([result.questions, result.also ?? undefined]).toEqual([undefined, undefined]);
    const honest = buildBrief(text, extractWithRules(messageView(text).text)).items.filter((item) => item.place === "clear").map(({ type }) => type);
    expect(brief.items.filter((item) => item.place === "clear").map(({ type }) => type).filter((type) => !honest.includes(type) && type !== "deadline")).toEqual([]);
  });

  it("returns quickly for long runs that once made the patterns backtrack", () => {
    const started = performance.now();
    for (const text of ["b".repeat(5_000) + "1", "hi ".repeat(2_000) + "1", "the ".repeat(2_000) + "1"]) messageView(text);
    expect(performance.now() - started).toBeLessThan(500);
  });
});
