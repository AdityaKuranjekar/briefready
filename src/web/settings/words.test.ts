import { describe, expect, it } from "vitest";
import { buildBrief } from "../../engine/buildBrief";
import type { ExtractedPoint } from "../../engine/types";
import { WORK_KINDS } from "./store";
import { applyWords, WORD_ID, kindHints } from "./words";

describe("applyWords", () => {
  it("returns the same brief when no extra words are provided or none match", () => {
    const source = "We need home, about and contact pages.";
    const points: ExtractedPoint[] = [
      {
        type: "pages",
        title: "Home, about and contact pages",
        quote: "home, about and contact pages",
        settles: [{ decisionId: "pages.list", quote: "home, about and contact pages" }],
      },
    ];
    const brief = buildBrief(source, points);
    expect(applyWords(brief, [])).toBe(brief);
    expect(applyWords(brief, ["scalable"])).toBe(brief);
  });

  it("marks a confirmed item unclear and adds a question when its quote contains an extra unclear word", () => {
    const source = "We need home, about and contact pages with a scalable layout.";
    const points: ExtractedPoint[] = [
      {
        type: "pages",
        title: "Home, about and contact pages",
        quote: "home, about and contact pages with a scalable layout",
        settles: [{ decisionId: "pages.list", quote: "home, about and contact pages" }],
      },
    ];
    const brief = buildBrief(source, points);
    const pagesBefore = brief.items.find((item) => item.type === "pages");
    expect(pagesBefore?.label).toBe("confirmed");
    expect(pagesBefore?.place).toBe("clear");

    const updated = applyWords(brief, ["scalable"]);
    const pagesAfter = updated.items.find((item) => item.type === "pages");
    expect(pagesAfter?.label).toBe("unclear");
    expect(pagesAfter?.place).toBe("waiting");
    expect(pagesAfter?.vagueWords.some((span) => span.quote.toLowerCase() === "scalable")).toBe(true);
    expect(pagesAfter?.openDecisions.some((id) => id.startsWith(WORD_ID))).toBe(true);

    const allQuestions = [...updated.questions, ...updated.laterQuestions];
    const asked = allQuestions.find((q) => q.id.startsWith(WORD_ID));
    expect(asked).toBeDefined();
    expect(asked?.ask.toLowerCase()).toContain("scalable");
    expect(asked?.itemIds).toContain(pagesAfter?.id);
  });

  it("matches whole words case-insensitively and avoids partial word matches", () => {
    const source = "We need a breakfast menu with home and contact pages.";
    const points: ExtractedPoint[] = [
      {
        type: "pages",
        title: "Breakfast menu pages",
        quote: "breakfast menu with home and contact pages",
        settles: [{ decisionId: "pages.list", quote: "home and contact pages" }],
      },
    ];
    const brief = buildBrief(source, points);
    expect(applyWords(brief, ["fast"])).toBe(brief);
    const updated = applyWords(brief, ["BREAKFAST"]);
    expect(updated.items.find((item) => item.type === "pages")?.label).toBe("unclear");
  });
});

describe("kindHints", () => {
  it("returns 3 to 5 plain checklist lines for every work kind", () => {
    for (const { value } of WORK_KINDS) {
      const lines = kindHints(value);
      expect(lines.length).toBeGreaterThanOrEqual(3);
      expect(lines.length).toBeLessThanOrEqual(5);
      for (const line of lines) {
        expect(line.trim().length).toBeGreaterThan(5);
        expect(line).not.toContain("—");
      }
    }
  });

  it("returns distinct guidance for web, app, shop, and brand", () => {
    expect(kindHints("web")).not.toEqual(kindHints("app"));
    expect(kindHints("shop")).not.toEqual(kindHints("brand"));
  });
});

it("an answer to an added word settles it, and different scripts never share a question", () => {
  const source = "A cafe website, home and contact pages, scalable, सुंदर and आसान.";
  const brief = buildBrief(source, [{ type: "pages", title: "Home and contact pages", quote: "home and contact pages, scalable, सुंदर and आसान",
    settles: [{ decisionId: "pages.list", quote: "home and contact pages" }] }]);
  const ids = (made: typeof brief) => [...made.questions, ...made.laterQuestions].map(({ id }) => id).filter((id) => id.startsWith(WORD_ID));
  expect(new Set(ids(applyWords(brief, ["scalable", "सुंदर", "आसान"]))).size).toBe(3);
  const told = applyWords(brief, ["scalable"], { [WORD_ID + "scalable"]: "Up to 20 pages later" });
  expect(ids(told)).toEqual([]);
  expect(told.items.flatMap(({ answers }) => answers ?? []).map(({ text }) => text)).toContain("Up to 20 pages later");
});
