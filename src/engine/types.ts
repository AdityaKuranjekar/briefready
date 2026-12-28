/** Shared contract. An extractor (rules or a model) proposes points; only the engine sets labels. */
export type Label = "confirmed" | "unclear" | "missing";
export type Place = "clear" | "clear-if" | "waiting";
export type ItemType = "pages" | "ordering" | "payments" | "booking" | "form" | "content" | "style" | "logo" | "deadline" | "budget" | "approval" | "hosting" | "upkeep" | "app" | "video" | "social" | "writing" | "photo" | "document" | "translation" | "other";

/** Offsets are UTF-16 indexes into the original request. `quote` equals source.slice(start, end). */
export interface Span { start: number; end: number; quote: string }

/** What an extractor may return. It has no label field on purpose. */
export interface ExtractedPoint {
  type: ItemType;
  title: string;
  /** Exact words from the request that state this point. */
  quote: string;
  /** Decisions the request already answers, each with the words that answer it. */
  settles: { decisionId: string; quote: string }[];
  /** A model-proposed item can only stay open until the client answers. */
  advisory?: true;
}

export const READING_REASONS = {
  request: ["work-request"],
  "too-vague": ["unspecified-work"],
  "not-a-request": ["no-client-request", "link-only", "gibberish", "copied-prompt", "code", "prompt-injection", "informational"],
  abusive: ["abuse", "sexual", "threat"],
} as const;
export type Reading = { [K in keyof typeof READING_REASONS]: { kind: K; reason: typeof READING_REASONS[K][number] } }[keyof typeof READING_REASONS];
export type WorkProposal = { type: ItemType; quote: string };
/** `decisionId` is "new" for a question our list does not have; `quote` is then the words it is about. */
export type QuestionProposal = { decisionId: string; question: string; quote?: string };
export type ExtraQuestion = { question: string; quote: string };
export interface ReadingDetails {
  work?: WorkProposal[];
  reading?: Reading;
  questions?: QuestionProposal[];
  also?: ExtraQuestion | null;
  /** One sentence saying the request back, checked against the message before use. */
  summary?: string;
}
export interface ExtractionProposal extends ReadingDetails { points: ExtractedPoint[] }

export interface Decision {
  id: string;
  type: ItemType;
  question: string;
  /** The same question, worded the way a person would type it to the client. */
  ask: string;
  why: string;
  options: string[];
  /** Our own estimate of the rework a wrong guess causes: 1 small, 3 large. */
  rework: 1 | 2 | 3;
}

/** The client's later answer, typed or tapped by the user. Always shown as an answer, never as a quote from the message. */
export interface Answer { decisionId: string; text: string }

export interface Item {
  id: string;
  type: ItemType;
  title: string;
  label: Label;
  place: Place;
  origin: "client" | "user";
  evidence: Span[];
  vagueWords: Span[];
  openDecisions: string[];
  /** The remaining parts of a compound decision, after checking client evidence. */
  questionParts?: Record<string, string[]>;
  answers?: Answer[];
  /** One plain sentence saying why the item is where it is. */
  reason: string;
  /** Set only by the user. Shown as "Your condition", never as confirmed. */
  condition?: string;
}

export interface Question extends Decision {
  itemIds: string[];
  /** The client's words an AI question is about, which may belong to no item. */
  about?: Span;
}
export interface RejectedPoint { point: ExtractedPoint; reason: "quote-not-found" | "negated" | "client-does-it" | "subject" }

export interface Brief {
  source: string;
  items: Item[];
  /** At most three, most important first. */
  questions: Question[];
  /** Other open decisions, so nothing is hidden. */
  laterQuestions: Question[];
  /** Sentences no item used. */
  unused: Span[];
  rejected: RejectedPoint[];
  /** What the user proposes for a decision the client has not made. It never settles anything. */
  suggestions?: Record<string, string>;
  reading?: Reading;
  work?: WorkProposal[];
  questionWording?: QuestionProposal[];
  also?: ExtraQuestion | null;
  summary?: string;
  /** Decisions still open that the message half answers, so they are listed but never asked. */
  notAsked?: Record<string, string>;
}
