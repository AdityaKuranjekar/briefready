import { describe, expect, it } from "vitest";
import type { Brief, Item } from "../../engine/types";
import {
  buildEstimate,
  clearEstimate,
  emptyDraft,
  formatEstimateText,
  formatIndianDigits,
  formatRupeeRange,
  formatRupees,
  isOpenItem,
  loadEstimate,
  saveEstimate,
  storageKeyFor,
  type EstimateDraft, formatRate, parseNonNegative } from "./estimate";

function makeItem(overrides: Partial<Item>): Item {
  return {
    id: "item-1",
    type: "pages",
    title: "Home page",
    label: "confirmed",
    place: "clear",
    origin: "client",
    evidence: [{ start: 0, end: 9, quote: "Home page" }],
    vagueWords: [],
    openDecisions: [],
    reason: "Stated clearly.",
    ...overrides,
  };
}

const sampleBrief: Brief = {
  source: "Build a home page and an online shop with checkout.",
  summary: "Home page and online shop.",
  items: [
    makeItem({ id: "i1", title: "Home page", label: "confirmed", place: "clear" }),
    makeItem({
      id: "i2",
      type: "ordering",
      title: "Online shop",
      label: "unclear",
      place: "waiting",
      openDecisions: ["ordering.catalogue"],
      reason: "Product count is open.",
    }),
    makeItem({
      id: "i3",
      type: "payments",
      title: "Checkout",
      label: "missing",
      place: "waiting",
      evidence: [],
      openDecisions: ["payments.gateway"],
      reason: "Payment method is not named.",
    }),
  ],
  questions: [],
  laterQuestions: [],
  unused: [],
  rejected: [],
};

function memoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.has(key) ? (map.get(key) ?? null) : null;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, value);
    },
  };
}

describe("formatIndianDigits and formatRupees", () => {
  it("formats small numbers without commas", () => {
    expect(formatIndianDigits(0)).toBe("0");
    expect(formatIndianDigits(999)).toBe("999");
    expect(formatRupees(500)).toBe("₹500");
  });

  it("uses Indian 3-2-2 digit grouping", () => {
    expect(formatRupees(1000)).toBe("₹1,000");
    expect(formatRupees(12500)).toBe("₹12,500");
    expect(formatRupees(123456)).toBe("₹1,23,456");
    expect(formatRupees(1234567)).toBe("₹12,34,567");
    expect(formatRupees(10000000)).toBe("₹1,00,00,000");
  });

  it("formats ranges with plain words and no em dashes", () => {
    expect(formatRupeeRange(10000, 10000)).toBe("₹10,000");
    expect(formatRupeeRange(10000, 15000)).toBe("₹10,000 to ₹15,000");
  });
});

describe("buildEstimate", () => {
  it("starts empty and never suggests hours or a rate", () => {
    const draft = emptyDraft();
    expect(draft.rate).toBe("");
    expect(draft.rows).toEqual({});

    const summary = buildEstimate(sampleBrief, draft);
    expect(summary.rate).toBeNull();
    expect(summary.rows).toHaveLength(3);
    expect(summary.rows[0]?.open).toBe(false);
    expect(summary.rows[1]?.open).toBe(true);
    expect(summary.rows[2]?.open).toBe(true);
    expect(summary.totalLowRupees).toBe(0);
    expect(summary.totalHighRupees).toBe(0);
  });

  it("treats confirmed items as single hours and open items as low/high hours", () => {
    expect(isOpenItem(sampleBrief.items[0]!)).toBe(false);
    expect(isOpenItem(sampleBrief.items[1]!)).toBe(true);
    expect(isOpenItem(sampleBrief.items[2]!)).toBe(true);

    const draft: EstimateDraft = {
      rate: "1500",
      rows: {
        i1: { hours: "4", low: "", high: "" },
        i2: { hours: "", low: "10", high: "18" },
        i3: { hours: "", low: "6", high: "12" },
      },
    };
    const summary = buildEstimate(sampleBrief, draft);
    expect(summary.rows[0]?.lowRupees).toBe(6000);
    expect(summary.rows[0]?.highRupees).toBe(6000);
    expect(summary.rows[1]?.lowRupees).toBe(15000);
    expect(summary.rows[1]?.highRupees).toBe(27000);
    expect(summary.rows[2]?.lowRupees).toBe(9000);
    expect(summary.rows[2]?.highRupees).toBe(18000);
    expect(summary.totalLowHours).toBe(20);
    expect(summary.totalHighHours).toBe(34);
    expect(summary.totalLowRupees).toBe(30000);
    expect(summary.totalHighRupees).toBe(51000);
  });

  it("makes totals add up exactly in whole rupees even with fractional hours", () => {
    const draft: EstimateDraft = {
      rate: "333",
      rows: {
        i1: { hours: "1.5", low: "", high: "" },
        i2: { hours: "", low: "1.5", high: "2.5" },
        i3: { hours: "", low: "0.5", high: "1.5" },
      },
    };
    const summary = buildEstimate(sampleBrief, draft);
    const sumLow = summary.rows.reduce((acc, row) => acc + row.lowRupees, 0);
    const sumHigh = summary.rows.reduce((acc, row) => acc + row.highRupees, 0);
    expect(summary.totalLowRupees).toBe(sumLow);
    expect(summary.totalHighRupees).toBe(sumHigh);
    for (const row of summary.rows) {
      expect(Number.isInteger(row.lowRupees)).toBe(true);
      expect(Number.isInteger(row.highRupees)).toBe(true);
    }
  });

  it("handles reversed low/high or invalid inputs safely", () => {
    const draft: EstimateDraft = {
      rate: "2000",
      rows: {
        i1: { hours: "-3", low: "", high: "" },
        i2: { hours: "", low: "10", high: "4" },
        i3: { hours: "", low: "abc", high: "5" },
      },
    };
    const summary = buildEstimate(sampleBrief, draft);
    expect(summary.rows[0]?.lowRupees).toBe(0);
    expect(summary.rows[1]?.lowHours).toBe(4);
    expect(summary.rows[1]?.highHours).toBe(10);
    expect(summary.rows[1]?.lowRupees).toBe(8000);
    expect(summary.rows[1]?.highRupees).toBe(20000);
    expect(summary.rows[2]?.lowHours).toBe(0);
    expect(summary.rows[2]?.highHours).toBe(5);
    expect(summary.totalLowRupees).toBe(8000);
    expect(summary.totalHighRupees).toBe(30000);
  });
});

describe("formatEstimateText", () => {
  it("formats a plain-text price sheet with Indian grouping and no em dashes", () => {
    const draft: EstimateDraft = {
      rate: "2500",
      rows: {
        i1: { hours: "4", low: "", high: "" },
        i2: { hours: "", low: "20", high: "36" },
        i3: { hours: "", low: "16", high: "20" },
      },
    };
    const summary = buildEstimate(sampleBrief, draft);
    const text = formatEstimateText(sampleBrief, summary);
    expect(text).toContain("Home page and online shop.");
    expect(text).toContain("Rate: ₹2,500 per hour");
    expect(text).toContain("- Home page: 4 hr, ₹10,000");
    expect(text).toContain("- Online shop (open): 20 to 36 hr, ₹50,000 to ₹90,000");
    expect(text).toContain("Total: 40 to 60 hr, ₹1,00,000 to ₹1,50,000");
    expect(text).not.toContain("\u2014");
    expect(text).not.toContain("\u2013");
  });
});

describe("local device persistence", () => {
  it("saves, loads, and clears under a briefready.* key", () => {
    const storage = memoryStorage();
    const key = storageKeyFor(sampleBrief);
    expect(key.startsWith("briefready.estimate.")).toBe(true);

    const draft: EstimateDraft = {
      rate: "1200",
      rows: { i1: { hours: "3", low: "", high: "" } },
    };
    saveEstimate(sampleBrief, draft, storage);
    expect(loadEstimate(sampleBrief, storage)).toEqual(draft);

    clearEstimate(sampleBrief, storage);
    expect(loadEstimate(sampleBrief, storage)).toEqual(emptyDraft());
  });
});

it("a rate keeps its paise, and a typing slip is not a number", () => {
  expect([formatRate(12.5), formatRate(1200)]).toEqual(["₹12.50", "₹1,200"]);
  expect([parseNonNegative("1e21"), parseNonNegative("1200")]).toEqual([null, 1200]);
});
