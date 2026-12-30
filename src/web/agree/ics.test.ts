import { describe, expect, it } from "vitest";
import type { Brief } from "../../engine/types";
import { buildFollowUpIcs, icsFilename, isValidDate } from "./ics";

const sampleBrief: Brief = {
  source: "Need a 3-page cafe website with menu and contact form. Logo is not ready yet.",
  summary: "Cafe website with menu and contact form.",
  items: [
    {
      id: "c1",
      type: "pages",
      title: "3 pages (Home, Menu, Contact)",
      label: "confirmed",
      place: "clear",
      origin: "client",
      evidence: [{ start: 7, end: 27, quote: "3-page cafe website" }],
      vagueWords: [],
      openDecisions: [],
      reason: "Pages are listed.",
    },
    {
      id: "c2",
      type: "logo",
      title: "Logo",
      label: "unclear",
      place: "waiting",
      origin: "client",
      evidence: [{ start: 57, end: 78, quote: "Logo is not ready yet" }],
      vagueWords: [],
      openDecisions: ["logo.owner"],
      reason: "Needs confirmation on who makes the logo.",
    },
  ],
  questions: [
    {
      id: "logo.owner",
      type: "logo",
      question: "Will you send the logo or should I design one?",
      ask: "Will you send the logo, or should I design one?",
      why: "Changes scope and price.",
      options: ["Yes, I will send it", "No, please design one"],
      rework: 2,
      itemIds: ["c2"],
    },
  ],
  laterQuestions: [],
  unused: [],
  rejected: [],
};

describe("isValidDate", () => {
  it("accepts real YYYY-MM-DD dates", () => {
    expect(isValidDate("2027-01-05")).toBe(true);
    expect(isValidDate("2028-02-29")).toBe(true);
  });

  it("rejects empty, malformed, and impossible calendar dates", () => {
    expect(isValidDate("")).toBe(false);
    expect(isValidDate("05-01-2027")).toBe(false);
    expect(isValidDate("2027-02-30")).toBe(false);
    expect(isValidDate("2027-13-01")).toBe(false);
    expect(isValidDate("2027-02-29")).toBe(false);
  });
});

describe("buildFollowUpIcs", () => {
  it("produces a valid RFC 5545 all-day VEVENT with CRLF endings", () => {
    const ics = buildFollowUpIcs(sampleBrief, "2027-01-31", {
      now: new Date("2026-12-30T10:00:00Z"),
      uid: "test-uid@briefready",
    });

    expect(ics.includes("\r\n")).toBe(true);
    expect(ics.replaceAll("\r\n", "")).not.toContain("\n");
    expect(ics.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
    expect(ics).toContain("VERSION:2.0\r\n");
    expect(ics).toContain("BEGIN:VEVENT\r\n");
    expect(ics).toContain("END:VEVENT\r\n");
    expect(ics).toContain("UID:test-uid@briefready\r\n");
    expect(ics).toContain("DTSTAMP:20261230T100000Z\r\n");
    expect(ics).toContain("DTSTART;VALUE=DATE:20270131\r\n");
    expect(ics).toContain("DTEND;VALUE=DATE:20270201\r\n");
    expect(ics).toContain("SUMMARY:Follow up: Cafe website with menu and contact form\r\n");
  });

  it("escapes special characters and folds lines longer than 75 octets", () => {
    const longBrief: Brief = {
      ...sampleBrief,
      summary: "Site, with; commas\\slashes and a very long title that must fold across multiple lines in the calendar file",
      questions: [
        {
          ...sampleBrief.questions[0]!,
          ask: "Confirm pages, colors; and \\path details\nsecond line here",
        },
      ],
    };

    const ics = buildFollowUpIcs(longBrief, "2027-01-10", {
      now: new Date("2026-12-30T10:00:00Z"),
    });

    const lines = ics.split("\r\n").filter((line) => line.length > 0);
    for (const line of lines) {
      expect(Buffer.byteLength(line, "utf8")).toBeLessThanOrEqual(75);
    }

    const unfolded = ics.replaceAll("\r\n ", "");
    expect(unfolded).toContain("Site\\, with\\; commas\\\\slashes");
    expect(unfolded).toContain("Confirm pages\\, colors\\; and \\\\path details\\nsecond line here");
  });

  it("throws on an invalid date", () => {
    expect(() => buildFollowUpIcs(sampleBrief, "2027-02-30")).toThrow();
  });
});

describe("icsFilename", () => {
  it("builds a clean .ics filename with the chosen date", () => {
    expect(icsFilename(sampleBrief, "2027-01-05")).toBe("follow-up-2027-01-05.ics");
  });
});
