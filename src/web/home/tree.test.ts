import { describe, expect, it } from "vitest";
import { boxY, endY, jobAt, jobsLayout, unsureY } from "./tree";

describe("the graph of 27 jobs", () => {
  it("spaces all 27 ends evenly, with each choice level with the middle of its nine", () => {
    const layout = jobsLayout(1440, 900);
    const steps = Array.from({ length: 26 }, (_, i) => (endY(layout, i + 1) - endY(layout, i)).toFixed(3));
    expect(new Set(steps).size).toBe(1);
    expect(boxY(layout, 1)).toBeCloseTo((endY(layout, 9) + endY(layout, 17)) / 2);
  });

  it("puts every job on screen once for each question, grouped by that question's answer", () => {
    for (let phrase = 0; phrase < 3; phrase++) {
      const jobs = Array.from({ length: 27 }, (_, end) => jobAt(phrase, end));
      expect(new Set(jobs).size).toBe(27);
      expect(jobs.every((job, end) => Math.floor(job / 3 ** (2 - phrase)) % 3 === Math.floor(end / 9))).toBe(true);
    }
  });

  it("keeps the fourth choice clear of the third, also on a short phone", () => {
    for (const layout of [jobsLayout(1366, 680), jobsLayout(360, 680, 300, 570)]) {
      expect(unsureY(layout) - boxY(layout, 2)).toBeGreaterThanOrEqual(58);
    }
  });
});
