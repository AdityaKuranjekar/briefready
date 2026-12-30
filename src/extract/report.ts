import { buildBrief } from "../engine/buildBrief";
import { locateQuote } from "../engine/quote";
import type { ExtractedPoint, Item, ItemType, Reading, ReadingDetails } from "../engine/types";
import { messageView } from "./guard";
import { honestTitle } from "./run";

export interface VerifiedQuote {
  type: ItemType;
  title: string;
  quote: string;
  matched: string;
  reason: string;
}

export interface MovedClaim {
  type: ItemType;
  title: string;
  quote: string;
  from: "confirmed";
  to: "unclear";
  reason: string;
}

export type DropKind =
  | "quote-not-found"
  | "hidden-or-injected"
  | "negated"
  | "client-does-it"
  | "subject"
  | "blocked";

export interface DroppedClaim {
  type: ItemType;
  title: string;
  quote: string;
  kind: DropKind;
  reason: string;
}

export interface TitleRewrite {
  type: ItemType;
  proposed: string;
  kept: string;
  quote: string;
  reason: string;
}

export interface GuardReport {
  verified: VerifiedQuote[];
  movedToUnclear: MovedClaim[];
  dropped: DroppedClaim[];
  rewrittenTitles: TitleRewrite[];
  strippedHidden: boolean;
  blocked?: Reading;
}

const blockedReasons: Record<string, string> = {
  "prompt-injection": "The message was stopped because it looks like a hidden instruction, not a client request.",
  "copied-prompt": "The message was stopped because it looks like a copied AI prompt, not a client request.",
  code: "The message was stopped because it looks like code, not a client request.",
  "link-only": "The message was stopped because it only contains links.",
  gibberish: "The message was stopped because it has no readable request.",
  "no-client-request": "The message was stopped because it does not ask for work.",
  abuse: "The message was stopped because it contains abusive language.",
  sexual: "The message was stopped because it contains inappropriate content.",
  threat: "The message was stopped because it contains a threat.",
};

const rejectedReasons = {
  "quote-not-found": "This quote does not appear word for word in the client's message.",
  negated: "The client said no to this, so it was dropped.",
  "client-does-it": "The client said they will handle this themselves, so it was dropped.",
  subject: "This describes the client's business, not work they asked you to do.",
} as const;

function matchItem(items: readonly Item[], type: ItemType, matchedQuote: string): Item | undefined {
  const sameType = items.filter((item) => item.type === type);
  return (
    sameType.find((item) =>
      item.evidence.some((span) => Boolean(locateQuote(span.quote, matchedQuote) || locateQuote(matchedQuote, span.quote))),
    ) ?? sameType[0]
  );
}

/** Pure report of what our code checks did to an AI answer, using the real checks without changing them. */
export function guardReport(
  source: string,
  proposed: readonly ExtractedPoint[],
  details?: ReadingDetails,
): GuardReport {
  const view = messageView(source);
  if (view.blocked) {
    const reason = blockedReasons[view.blocked.reason] ?? "The message was stopped before building a brief.";
    return {
      verified: [],
      movedToUnclear: [],
      dropped: proposed.map((point) => ({
        type: point.type,
        title: point.title,
        quote: point.quote,
        kind: "blocked",
        reason,
      })),
      rewrittenTitles: [],
      strippedHidden: view.injection,
      blocked: view.blocked,
    };
  }

  const cleaned = proposed.map((point) => ({
    ...point,
    title: honestTitle(point.title, point.quote),
  }));
  const brief = buildBrief(source, cleaned, details);

  const verified: VerifiedQuote[] = [];
  const movedToUnclear: MovedClaim[] = [];
  const dropped: DroppedClaim[] = [];
  const rewrittenTitles: TitleRewrite[] = [];

  for (let index = 0; index < proposed.length; index++) {
    const point = proposed[index]!;
    const keptTitle = cleaned[index]!.title;
    const span = locateQuote(view.text, point.quote);

    if (!span) {
      const fromHidden = view.injection && Boolean(locateQuote(source, point.quote));
      dropped.push({
        type: point.type,
        title: point.title,
        quote: point.quote,
        kind: fromHidden ? "hidden-or-injected" : "quote-not-found",
        reason: fromHidden
          ? "This quote came from hidden text or an instruction that was removed before checking."
          : rejectedReasons["quote-not-found"],
      });
      continue;
    }

    const rejected = brief.rejected.find(
      (entry) => entry.point.type === point.type && entry.point.quote === point.quote,
    );
    if (rejected) {
      dropped.push({
        type: point.type,
        title: point.title,
        quote: point.quote,
        kind: rejected.reason,
        reason: rejectedReasons[rejected.reason],
      });
      continue;
    }

    if (point.title.trim() && keptTitle.toLowerCase() !== point.title.trim().toLowerCase()) {
      rewrittenTitles.push({
        type: point.type,
        proposed: point.title,
        kept: keptTitle,
        quote: span.quote,
        reason: "The AI used words not in the client's quote, so the title was changed back to their words.",
      });
    }

    verified.push({
      type: point.type,
      title: keptTitle,
      quote: point.quote,
      matched: span.quote,
      reason: "Found word for word in the client's message.",
    });

    let missingSettleQuote = false;
    for (const settle of point.settles) {
      if (locateQuote(view.text, settle.quote)) continue;
      missingSettleQuote = true;
      const fromHidden = view.injection && Boolean(locateQuote(source, settle.quote));
      dropped.push({
        type: point.type,
        title: keptTitle,
        quote: settle.quote,
        kind: fromHidden ? "hidden-or-injected" : "quote-not-found",
        reason: fromHidden
          ? "This proof quote came from hidden text or an instruction that was removed before checking."
          : "This proof quote does not appear word for word in the client's message.",
      });
    }

    const item = matchItem(brief.items, point.type, span.quote);
    if (!item) continue;

    if (item.label === "unclear") {
      movedToUnclear.push({
        type: point.type,
        title: item.title,
        quote: span.quote,
        from: "confirmed",
        to: "unclear",
        reason: item.reason,
      });
    } else if (point.settles.length > 0 && item.place === "waiting") {
      movedToUnclear.push({
        type: point.type,
        title: item.title,
        quote: span.quote,
        from: "confirmed",
        to: "unclear",
        reason: missingSettleQuote
          ? "The proof quote was not in the message, so this stays unclear."
          : "The quote is in the message, but it does not settle this decision yet.",
      });
    }
  }

  return {
    verified,
    movedToUnclear,
    dropped,
    rewrittenTitles,
    strippedHidden: view.injection,
  };
}
