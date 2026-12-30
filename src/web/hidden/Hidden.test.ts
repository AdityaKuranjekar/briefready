import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Hidden, findHidden } from "./Hidden";
import { hideExtra, parseExtraWords, unhideExtra } from "./words";

describe("parseExtraWords", () => {
  it("splits comma and newline separated words and drops blanks", () => {
    expect(parseExtraWords(" Acme Corp , , Beta\nGamma  \n ")).toEqual([
      "Acme Corp",
      "Beta",
      "Gamma",
    ]);
  });

  it("accepts a string array and deduplicates case-insensitively", () => {
    expect(parseExtraWords(["Acme", " acme ", "Beta", ""])).toEqual(["Acme", "Beta"]);
  });
});

describe("hideExtra", () => {
  it("returns unchanged text and empty entries when text or words are empty", () => {
    expect(hideExtra("", ["Acme"])).toEqual({ text: "", entries: [] });
    expect(hideExtra("Hello world", [])).toEqual({ text: "Hello world", entries: [] });
    expect(hideExtra("Hello world", " , \n ")).toEqual({ text: "Hello world", entries: [] });
  });

  it("swaps each word for [HIDDEN_1] and so on, using the same label for the same word", () => {
    const result = hideExtra("Call Acme about Project X. Acme confirmed Project X.", [
      "Acme",
      "Project X",
    ]);
    expect(result.text).toBe("Call [HIDDEN_1] about [HIDDEN_2]. [HIDDEN_1] confirmed [HIDDEN_2].");
    expect(result.entries).toEqual([
      { placeholder: "[HIDDEN_1]", value: "Acme" },
      { placeholder: "[HIDDEN_2]", value: "Project X" },
    ]);
  });

  it("reuses the same label across case differences", () => {
    const result = hideExtra("Acme met acme and ACME.", ["acme"]);
    expect(result.text).toBe("[HIDDEN_1] met [HIDDEN_1] and [HIDDEN_1].");
    expect(result.entries).toEqual([{ placeholder: "[HIDDEN_1]", value: "Acme" }]);
  });

  it("matches longest words first so longer phrases are not split by shorter ones", () => {
    const result = hideExtra("We build for Acme Corp and Acme.", ["Acme", "Acme Corp"]);
    expect(result.text).toBe("We build for [HIDDEN_1] and [HIDDEN_2].");
    expect(result.entries).toEqual([
      { placeholder: "[HIDDEN_1]", value: "Acme Corp" },
      { placeholder: "[HIDDEN_2]", value: "Acme" },
    ]);
  });

  it("handles special regex characters safely", () => {
    const result = hideExtra("Use C++ for $500 (beta) at foo.bar [v1] a+b? x\\y.", [
      "C++",
      "$500",
      "(beta)",
      "foo.bar",
      "[v1]",
      "a+b?",
      "x\\y",
    ]);
    expect(result.text).toBe(
      "Use [HIDDEN_1] for [HIDDEN_2] [HIDDEN_3] at [HIDDEN_4] [HIDDEN_5] [HIDDEN_6] [HIDDEN_7].",
    );
    expect(result.entries).toHaveLength(7);
    expect(unhideExtra(result.text, result.entries)).toBe(
      "Use C++ for $500 (beta) at foo.bar [v1] a+b? x\\y.",
    );
  });

  it("does not re-match generated placeholders or collide with existing ones", () => {
    const result = hideExtra("Keep [HIDDEN_1] and hide HIDDEN now.", ["HIDDEN"]);
    expect(result.text).toBe("Keep [HIDDEN_1] and hide [HIDDEN_2] now.");
    expect(result.entries).toEqual([{ placeholder: "[HIDDEN_2]", value: "HIDDEN" }]);
  });

  it("accepts a comma-separated string of words directly", () => {
    const result = hideExtra("Build for Sunita Traders and Kaveri Mills.", "Sunita Traders, Kaveri Mills");
    expect(result.text).toBe("Build for [HIDDEN_1] and [HIDDEN_2].");
    expect(result.entries).toHaveLength(2);
  });
});

describe("findHidden", () => {
  it("formats the summary line for phone, email, and UPI", () => {
    const found = findHidden("Call 9876543210 or mail meera@studio.in, pay meera@oksbi", "");
    expect(found.summary).toBe("We will hide 3 details: phone, email, UPI");
    expect(found.items.map((item) => item.label)).toEqual(["phone", "email", "UPI"]);
  });

  it("uses singular detail when only one item is found", () => {
    const found = findHidden("Call 9876543210 tomorrow.", "");
    expect(found.summary).toBe("We will hide 1 detail: phone");
  });

  it("deduplicates kind labels while keeping the total count", () => {
    const found = findHidden("Call 9876543210 or 9123456789, mail meera@studio.in", "");
    expect(found.summary).toBe("We will hide 3 details: phone, email");
    expect(found.items).toHaveLength(3);
  });

  it("combines mask() entries and extra words", () => {
    const found = findHidden("Call 9876543210 for Project Lotus.", "Project Lotus");
    expect(found.summary).toBe("We will hide 2 details: phone, extra word");
    expect(found.items).toEqual([
      { label: "phone", placeholder: "[PHONE_1]", value: "9876543210" },
      { label: "extra word", placeholder: "[HIDDEN_1]", value: "Project Lotus" },
    ]);
  });
});

describe("Hidden component", () => {
  it("renders nothing when message and extra are empty", () => {
    const html = renderToStaticMarkup(
      createElement(Hidden, { message: "", extra: "", onExtra: () => {} }),
    );
    expect(html).toBe("");
  });

  it("shows the summary line and each value beside its label", () => {
    const html = renderToStaticMarkup(
      createElement(Hidden, {
        message: "Call 9876543210 or mail meera@studio.in, pay meera@oksbi",
        extra: "",
        onExtra: () => {},
      }),
    );
    expect(html).toContain("We will hide 3 details: phone, email, UPI");
    expect(html).toContain("9876543210");
    expect(html).toContain("meera@studio.in");
    expect(html).toContain("meera@oksbi");
    expect(html).toContain("Extra words to hide");
  });

  it("shows the extra words box even when no personal details are detected yet", () => {
    const html = renderToStaticMarkup(
      createElement(Hidden, {
        message: "Need a 3-page website for our bakery.",
        extra: "Sweet Crumb",
        onExtra: () => {},
      }),
    );
    expect(html).toContain("Extra words to hide");
    expect(html).toContain("Sweet Crumb");
  });
});
