import { describe, expect, it } from "vitest";
import { DECISIONS } from "../engine/decisions";
import { replyChecks, tasteChoices, type TasteKind } from "./index";
import { CHOICES, choicesFor, titleFor } from "./choices";

describe("choices", () => {
  it("is keyed by questions the engine really has", () => {
    const ids = new Set(DECISIONS.map(({ id }) => id));
    for (const id of Object.keys(CHOICES)) expect(ids.has(id), id).toBe(true);
  });

  it("offers two to four picks, none of which promises a price, a date or free work", () => {
    for (const [id, options] of Object.entries(CHOICES)) {
      expect(options.length, id).toBeGreaterThanOrEqual(2);
      expect(options.length, id).toBeLessThanOrEqual(4);
      for (const { value } of options) expect(replyChecks("My suggestion: " + value + ". Does that work for you?", ""), value).toEqual([]);
    }
  });

  it("keeps every label short enough for one line, taste words included", () => {
    const labels = Object.values(CHOICES).flat().map(({ label }) => label);
    for (const kind of ["logo", "web", "video", "writing", "photo"] as TasteKind[]) {
      for (const word of ["premium", "modern", "clean", "catchy", "simple"]) {
        const [found] = tasteChoices("We want something " + word + ".", kind);
        labels.push(...choicesFor("style.reference", found!.options).options.map(({ label }) => label));
      }
    }
    for (const label of labels) expect(label.length, label).toBeLessThanOrEqual(27);
  });

  it("gives dates two picks and a date field", () => {
    expect(choicesFor("deadline.date")).toMatchObject({ date: true, options: [{ label: "This week" }, { label: "This month" }] });
  });

  it("uses the choices for the client's taste word when there are some", () => {
    expect(choicesFor("style.reference", ["quiet and spacious"]).options).toEqual([{ label: "Quiet and spacious", value: "quiet and spacious" }]);
    expect(choicesFor("style.reference", []).options).toEqual(CHOICES["style.reference"]);
  });

  it("offers nothing to pick for a question it does not know, so a text field is shown", () => {
    expect(choicesFor("open-1")).toEqual({ options: [], date: false });
  });
});

describe("the title the freelancer reads", () => {
  it("never speaks to the client when our table has the question", () => {
    for (const { id, question } of DECISIONS) expect(titleFor(id, question), id).not.toMatch(/\byou\b/iu);
  });
  it("matches the choices when they are about the client's own word", () => {
    expect(titleFor("logo.reference", "Which logos or brands do you like?", ["big bold lettering"])).toBe("Which of these is closest?");
    expect(titleFor("ai.1", "Is this for one shop or two?")).toBe("Is this for one shop or two?");
  });
});
