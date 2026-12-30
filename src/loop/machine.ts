import type { EmailDraft, Freedom, LoopState } from "./types";

export type LoopSignal = "publish" | "draft" | "sent" | "sent-signoff" | "replied" | "reviewed" | "sign" | "stop";

const open = { publish: "draft", draft: "needs-approval", replied: "answered", stop: "stopped" } as const;

const TABLE: Record<LoopState, Partial<Record<LoopSignal, LoopState>>> = {
  draft: open,
  "needs-approval": { ...open, sent: "waiting", "sent-signoff": "ready" },
  waiting: open,
  answered: { ...open, reviewed: "ready" },
  ready: { ...open, sign: "signed" },
  signed: { publish: "draft", stop: "stopped" },
  stopped: {},
};

/** The next state, or null when the table refuses the move. */
export const move = (from: LoopState, signal: LoopSignal): LoopState | null => TABLE[from][signal] ?? null;

export type Decision = "refuse" | "owner-sends" | "approval" | "auto";

/** What may happen at a freedom level. A change to the brief always waits for the owner. */
export function decide(freedom: Freedom, action: EmailDraft["purpose"] | "change"): Decision {
  if (![0, 1, 2].includes(freedom)) return "refuse";
  if (action === "change") return "approval";
  if (freedom === 0) return "owner-sends";
  return freedom === 2 && action === "reminder" ? "auto" : "approval";
}
