import { buildBrief } from "../engine/buildBrief";
import { messageView } from "../extract/guard";
import { extractWithRules } from "../extract/rules";
import { drift, type Drift } from "./drift";
import type { SharedPoint } from "./types";

/** Reads a later message with the rules engine and compares it with what was agreed. */
export function compareMessage(agreed: SharedPoint[], message: string): Drift {
  const view = messageView(message);
  const brief = buildBrief(message, view.blocked ? [] : extractWithRules(view.text));
  return drift(agreed, brief.items.filter((item) => item.evidence.length > 0).map((item) => ({
    title: item.title,
    quote: item.evidence[0]!.quote,
    status: item.label,
  })));
}
