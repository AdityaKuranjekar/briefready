import { describe, expect, it } from "vitest";
import { decide, move, type LoopSignal } from "./machine";
import type { LoopState } from "./types";

const states: LoopState[] = ["draft", "needs-approval", "waiting", "answered", "ready", "signed", "stopped"];
const signals: LoopSignal[] = ["publish", "draft", "sent", "sent-signoff", "replied", "reviewed", "sign", "stop"];
const allowed: Record<LoopState, Partial<Record<LoopSignal, LoopState>>> = {
  draft: { publish: "draft", draft: "needs-approval", replied: "answered", stop: "stopped" },
  "needs-approval": { publish: "draft", draft: "needs-approval", sent: "waiting", "sent-signoff": "ready", replied: "answered", stop: "stopped" },
  waiting: { publish: "draft", draft: "needs-approval", replied: "answered", stop: "stopped" },
  answered: { publish: "draft", draft: "needs-approval", replied: "answered", reviewed: "ready", stop: "stopped" },
  ready: { publish: "draft", draft: "needs-approval", replied: "answered", sign: "signed", stop: "stopped" },
  signed: { publish: "draft", stop: "stopped" },
  stopped: {},
};

describe("state table", () => {
  for (const from of states) {
    for (const signal of signals) {
      const to = allowed[from][signal] ?? null;
      it(`${from} + ${signal} -> ${to ?? "refused"}`, () => expect(move(from, signal)).toBe(to));
    }
  }
});

describe("freedom", () => {
  it.each([
    [0, "questions", "owner-sends"], [0, "reminder", "owner-sends"], [0, "signoff", "owner-sends"],
    [1, "questions", "approval"], [1, "reminder", "approval"], [1, "signoff", "approval"],
    [2, "questions", "approval"], [2, "reminder", "auto"], [2, "signoff", "approval"],
    [0, "change", "approval"], [1, "change", "approval"], [2, "change", "approval"],
    [3, "reminder", "refuse"], [-1, "questions", "refuse"],
  ] as const)("level %s, %s: %s", (freedom, action, result) => {
    expect(decide(freedom as 0, action)).toBe(result);
  });
});
