import type { Span } from "../engine/types";

export type CheckKind = "price" | "date" | "unlimited" | "accept";
/** Offsets are UTF-16 indexes into the reply. `quote` equals reply.slice(start, end). */
export interface ReplyCheck extends Span { kind: CheckKind; note: string }

export type ContradictionKind = "simplicity" | "urgency" | "budget" | "same";
export interface Contradiction { kind: ContradictionKind; first: Span; second: Span; question: string }

export interface TasteChoice extends Span {
  /** The client's word, exactly as written. */
  word: string;
  options: string[];
  question: string;
}

export interface ReplyQuestion { id: string; text: string }
/** The reply around its questions. `heading` is the line that introduces them; `numbered` says how they are marked. */
export interface ReplyParts { before: string[]; heading?: string; questions: ReplyQuestion[]; after: string[]; numbered: boolean }

export interface OpenQuestion { id: string; ask: string; options?: readonly string[] }
export interface FoundAnswer extends Span { id: string; answer: string }
export interface AnswerMatch { found: FoundAnswer[]; open: string[] }
