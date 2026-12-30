import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Finish } from "./Finish";
import { nextStep, type GuideState } from "./NextStep";
import { TOUR_STEPS } from "./steps";
import { nextStepAt, placeCard, Tour } from "./Tour";

const start: GuideState = { openQuestions: 3, replyCopied: false, clientLink: false, answersWaiting: 0, signed: false };
const action = (change: Partial<GuideState>) => nextStep({ ...start, ...change }).action;

describe("nextStep", () => {
  it("walks the loop from reply to hand over", () => {
    expect(action({})).toBe("copy");
    expect(action({ replyCopied: true })).toBe("link");
    expect(action({ clientLink: true })).toBe("check");
    expect(action({ clientLink: true, answersWaiting: 2 })).toBe("review");
    expect(action({ clientLink: true, openQuestions: 0 })).toBe("signoff");
    expect(action({ signed: true, answersWaiting: 2 })).toBe("handover");
  });
  it("offers the link when nothing is left to ask", () => expect(action({ openQuestions: 0 })).toBe("link"));
  it("counts in plain words", () => {
    expect(nextStep({ ...start, openQuestions: 1 }).text).toMatch(/^1 question is/);
    expect(nextStep({ ...start, answersWaiting: 1 }).text).toContain("1 answer.");
  });
});

describe("tour", () => {
  it("has five steps and draws nothing until asked", () => {
    expect(TOUR_STEPS).toHaveLength(5);
    expect(renderToStaticMarkup(h(Tour, { open: false, onClose: () => {} }))).toBe("");
  });
  it("passes over missing steps both ways", () => {
    const there = (at: number) => at === 0 || at === 3;
    expect(nextStepAt(5, 0, 1, there)).toBe(3);
    expect(nextStepAt(5, 3, -1, there)).toBe(0);
    expect(nextStepAt(5, 3, 1, there)).toBe(-1);
  });
  it("keeps the card on a narrow screen and off the element", () => {
    const card = { width: 340, height: 200 }, view = { width: 390, height: 800 };
    expect(placeCard({ top: 100, bottom: 200, left: 20 }, card, view)).toEqual({ left: 12, top: 588 });
    expect(placeCard({ top: 650, bottom: 700, left: 20 }, card, view)).toEqual({ left: 12, top: 12 });
  });
  it("sits below, or above, on a wide screen", () => {
    const card = { width: 340, height: 200 }, view = { width: 1280, height: 800 };
    expect(placeCard({ top: 100, bottom: 200, left: 1200 }, card, view)).toEqual({ left: 928, top: 212 });
    expect(placeCard({ top: 600, bottom: 700, left: 40 }, card, view)).toEqual({ left: 40, top: 388 });
    expect(placeCard({ top: 100, bottom: 200, left: 40, right: 600 }, card, view)).toEqual({ left: 624, top: 100 });
  });
});

describe("Finish", () => {
  it("shows only the given parts, and starts with the main ones open", () => {
    const html = renderToStaticMarkup(h(Finish, { client: h("p", null, "inside"), agreement: "x" }));
    expect(html).toContain("Talk to the client");
    expect(html).toContain("Hand it over");
    expect(html).not.toContain("Before you price");
    expect(html).toContain("inside");
    expect(html).not.toContain(">x<");
    expect(html).toContain('aria-expanded="false"');
  });
});
