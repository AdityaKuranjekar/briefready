import { describe, expect, it } from "vitest";
import { buildBrief } from "../engine/buildBrief";
import { extractWithRules } from "../extract/rules";
import { replyText } from "../reply";
import { cases } from "./cases";
import { answersFound, contradictions, replyChecks, replyParts, replyString, tasteChoices, withoutQuestion } from "./index";
import { openQuestions, run } from "./run";

describe("invented cases", () => {
  it.each(cases)("$fn: $id", (c) => {
    const got = run(c);
    if (c.fn === "answers") expect(got).toEqual(c.expect);
    else if (c.fn === "checks") expect(got).toEqual(c.expect);
    else expect(got).toEqual(c.expect);
  });
  it("has at least 60 cases, a third of them traps", () => {
    const traps = cases.filter((c) => Object.keys(c.expect).length === 0);
    expect(cases.length).toBeGreaterThanOrEqual(60);
    expect(traps.length * 3).toBeGreaterThanOrEqual(cases.length);
  });
});

describe("positions", () => {
  it("are exact UTF-16 offsets", () => {
    const reply = "😀 Hello.\nI'll deliver by Friday for ₹900.";
    const found = replyChecks(reply, "");
    expect(found.map((f) => f.kind)).toEqual(["date", "price"]);
    for (const f of found) expect(reply.slice(f.start, f.end)).toBe(f.quote);
    const message = "😀 Keep everything the same. Redesign the site with a premium feel.";
    const [pair] = contradictions(message);
    for (const s of [pair!.first, pair!.second]) expect(message.slice(s.start, s.end)).toBe(s.quote);
    const [choice] = tasteChoices(message);
    expect(message.slice(choice!.start, choice!.end)).toBe("premium");
    expect(choice!.question).toContain("“premium”");
    expect(choice!.options.length).toBeGreaterThanOrEqual(2);
    const answer = "😀 Pay online.";
    const [a] = answersFound(openQuestions(["payments.how"]), answer).found;
    expect(answer.slice(a!.start, a!.end)).toBe(a!.quote);
  });
});

describe("leaving a question out", () => {
  const questions = openQuestions(["pages.list", "payments.how", "deadline.date"]);
  const frame = (heading: string, mark: (i: number) => string) =>
    ["Hello!", "", heading, ...questions.map((q, i) => mark(i) + q.ask), "", "Thank you."].join("\n");
  const reply = frame("Before I give you a price, could you tell me:", (i) => i + 1 + ". ");
  const parts = replyParts(reply, questions);
  const drop = (...ids: string[]) => replyString(ids.reduce(withoutQuestion, parts));

  it("finds questions by their ids and round-trips", () => {
    expect(parts.questions.map((q) => q.id)).toEqual(["pages.list", "payments.how", "deadline.date"]);
    expect(replyString(parts)).toBe(reply);
  });
  it("renumbers", () => expect(drop("pages.list")).toContain("tell me:\n1. Should people pay online, or on delivery?\n2. What date"));
  it("handles one left", () => expect(drop("pages.list", "deadline.date")).toContain("tell me:\n1. Should people pay online, or on delivery?\n\nThank you."));
  it("handles none left", () => expect(drop("pages.list", "payments.how", "deadline.date")).toBe("Hello!\n\nThank you."));
  it("recounts a heading that counts", () => {
    const counted = replyParts(frame("Could you help with three things?", () => "- "), questions);
    expect(replyString(withoutQuestion(counted, "pages.list"))).toContain("two things?\n- Should people");
  });
  it("ignores an unknown id", () => expect(drop("nope")).toBe(reply));
  it("leaves a reply with no questions alone", () => expect(replyString(replyParts("Hi:\nBye.", questions))).toBe("Hi:\nBye."));
});

const messages = [
  "We need a logo for our new gym. Something bold. We need it by 15 January.",
  "We need a website with online payment, keep it simple. Budget is 20000.",
  "Need a short video, urgent. We want unlimited changes.",
];

describe("with the real reply", () => {
  it.each(messages)("warns about nothing in our own draft: %s", (message) => {
    const brief = buildBrief(message, extractWithRules(message));
    const text = replyText(brief);
    expect(text).not.toBe("");
    expect(replyChecks(text, message)).toEqual([]);
  });
});

describe("speed", () => {
  const long = "Keep it simple, urgent, premium login payment chat I'll deliver by Friday for Rs 500. ".repeat(80).slice(0, 6000);
  const unbroken = ["a ".repeat(3000), "1".repeat(6000), "by ".repeat(2000), "I can ".repeat(1000)];
  const questions = openQuestions(["pages.list", "payments.how", "budget.range"]);
  const functions: [string, (text: string) => unknown][] = [
    ["replyChecks", (t) => replyChecks(t, long)], ["contradictions", contradictions], ["tasteChoices", tasteChoices],
    ["withoutQuestion", (t) => replyString(withoutQuestion(replyParts(t, questions), "pages.list"))],
    ["answersFound", (t) => answersFound(questions, t)],
  ];
  it.each(functions)("%s stays under 5 ms on 6,000 characters", (_, fn) => {
    for (const text of [long, ...unbroken]) {
      fn(text);
      const times = [0, 1, 2, 3, 4].map(() => { const s = performance.now(); fn(text); return performance.now() - s; });
      expect(times.sort((a, b) => a - b)[2]).toBeLessThan(5);
    }
  });
});

describe("taste choices fit the work", () => {
  const options = (message: string) => tasteChoices(message)[0]!.options;

  it("offers video choices for a video, though a logo is mentioned nearer the word", () => {
    const video = options("We need a short video for our gym's opening. We'll send the clips and the logo. Something catchy.");
    expect(video).toEqual(options("Need a catchy video."));
    expect(video).not.toEqual(options("Need a catchy logo."));
  });

  it("offers none, and asks for an example, when no set fits", () => {
    for (const message of ["Need a catchy poster.", "We want something catchy for Diwali."]) {
      const [choice] = tasteChoices(message);
      expect(choice!.options).toEqual([]);
      expect(choice!.question).toContain("example");
    }
  });
});
