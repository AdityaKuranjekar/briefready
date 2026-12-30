import { contradictions } from "../../assist/contradictions";
import { DECISIONS, decisionsFor } from "../../engine/decisions";
import type { Brief } from "../../engine/types";

export type QuoteVerdict = "yes" | "yes-with-conditions" | "not-yet";

export interface ReadyReason {
  kind: "price" | "clash" | "open" | "condition";
  text: string;
}

export interface Readiness {
  verdict: QuoteVerdict;
  label: "Yes" | "Yes with conditions" | "Not yet";
  settled: number;
  total: number;
  summary: string;
  reasons: ReadyReason[];
}

const LABELS: Record<QuoteVerdict, Readiness["label"]> = {
  yes: "Yes",
  "yes-with-conditions": "Yes with conditions",
  "not-yet": "Not yet",
};

const decisionById = new Map(DECISIONS.map((decision) => [decision.id, decision]));

export function assessReadiness(brief: Brief): Readiness {
  let total = 0;
  let settled = 0;

  for (const item of brief.items) {
    const known = decisionsFor(item.type).map((decision) => decision.id);
    const allIds = new Set([...known, ...item.openDecisions]);
    const openIds = new Set(item.openDecisions);
    total += allIds.size;
    settled += Math.max(0, allIds.size - openIds.size);
  }

  const summary = `${settled} of ${total} decisions settled`;

  if (brief.reading && brief.reading.kind !== "request") {
    return {
      verdict: "not-yet",
      label: LABELS["not-yet"],
      settled,
      total,
      summary,
      reasons: [{ kind: "open", text: "This message does not ask for work to quote." }],
    };
  }

  if (brief.items.length === 0) {
    return {
      verdict: "not-yet",
      label: LABELS["not-yet"],
      settled,
      total,
      summary,
      reasons: [{ kind: "open", text: "No work items are in this brief yet." }],
    };
  }

  const reasons: ReadyReason[] = [];
  let hasPriceBlocker = false;
  let hasClash = false;
  let hasConditionOrOpen = false;

  for (const clash of contradictions(brief.source)) {
    hasClash = true;
    reasons.push({
      kind: "clash",
      text: `Clash: "${clash.first.quote}" and "${clash.second.quote}". ${clash.question}`,
    });
  }

  for (const item of brief.items) {
    if (item.place === "clear-if" && item.condition) {
      hasConditionOrOpen = true;
      reasons.push({
        kind: "condition",
        text: `${item.title}: depends on your condition (${item.condition}).`,
      });
      continue;
    }

    if (item.place !== "waiting") continue;

    if (item.openDecisions.length === 0) {
      hasConditionOrOpen = true;
      reasons.push({ kind: "open", text: `${item.title}: ${item.reason}` });
      continue;
    }

    for (const id of item.openDecisions) {
      const decision = decisionById.get(id);
      if (decision && decision.rework === 3) {
        hasPriceBlocker = true;
        reasons.push({ kind: "price", text: `${item.title}: ${decision.why}` });
      } else {
        hasConditionOrOpen = true;
        reasons.push({
          kind: "open",
          text: `${item.title}: ${decision ? decision.why : item.reason}`,
        });
      }
    }
  }

  const verdict: QuoteVerdict =
    hasClash || hasPriceBlocker ? "not-yet" : hasConditionOrOpen ? "yes-with-conditions" : "yes";

  return {
    verdict,
    label: LABELS[verdict],
    settled,
    total,
    summary,
    reasons,
  };
}
