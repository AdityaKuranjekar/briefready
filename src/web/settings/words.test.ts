import { describe, expect, it } from "vitest";
import { buildBrief } from "../../engine/buildBrief";
import type { ExtractedPoint } from "../../engine/types";
import { WORK_KINDS } from "./store";
import { applyWords, kindHints } from "./words";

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
    expect(pagesAfter?.openDecisions.some((id) => id.startsWith("extra."))).toBe(true);

    const allQuestions = [...updated.questions, ...updated.laterQuestions];
    const asked = allQuestions.find((q) => q.id.startsWith("extra."));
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
