/**
 * Shared contract for the client loop: ask, wait, remind, read the answer, update, sign off.
 * A fixed table in code decides every step. No model output can move a project to another state.
 */
import type { Receipt } from "./ledger";

export type LoopState = "draft" | "needs-approval" | "waiting" | "answered" | "ready" | "signed" | "stopped";

/** What the freelancer chose to share. Never the raw message, private notes or masked values. */
export interface SharedPoint { id: string; title: string; status: "confirmed" | "unclear" | "missing"; quote?: string }
export interface SharedQuestion { id: string; decisionId: string; ask: string; options: string[] }

export interface Snapshot {
  version: number;
  title: string;
  points: SharedPoint[];
  questions: SharedQuestion[];
}

/** A question and the client's own answer to it, accepted by the owner. */
export interface Agreed { ask: string; answer: string }

export interface ClientAnswer { questionId: string; text: string }
export interface ClientReply {
  /** The snapshot version the client was looking at. */
  version: number;
  answers: ClientAnswer[];
  comment?: string;
}

/** One proposed change to the brief. It changes nothing until the owner accepts it. */
export interface Proposal {
  id: string;
  questionId: string;
  decisionId: string;
  /** The client's answer, word for word. */
  text: string;
  /** "open" when the answer settles nothing, such as "not sure yet". It can never be accepted as settled. */
  kind: "answer" | "open";
  decided?: "accepted" | "kept-open";
}

/** 0 only drafts. 1 asks before every email. 2 may send reminders alone. Never higher: a person always sends questions. */
export type Freedom = 0 | 1 | 2;

export interface Rules {
  freedom: Freedom;
  /** Emails a day for this project, 0 to 3. */
  dailyEmails: number;
  remindAfterDays: number;
  maxRounds: number;
}
export const DEFAULT_RULES: Rules = { freedom: 1, dailyEmails: 3, remindAfterDays: 3, maxRounds: 4 };

export interface EmailDraft { id: string; purpose: "questions" | "reminder" | "signoff"; subject: string; body: string }
export interface LoopEvent { at: number; by: "owner" | "client" | "system"; what: string }
export interface Signoff { name: string; at: number; version: number; /** SHA-256 of the exact signed snapshot. */ digest: string }

export interface OwnerView {
  id: string;
  state: LoopState;
  snapshot: Snapshot;
  rules: Rules;
  round: number;
  clientEmail?: string;
  /** False when no mail service is set up: the owner copies the draft and sends it. */
  canEmail: boolean;
  pending?: EmailDraft;
  proposals: Proposal[];
  agreed: Agreed[];
  comments: { at: number; text: string }[];
  events: LoopEvent[];
  signoff?: Signoff;
  /** Made at sign-off. Projects from before the record have none. */
  receipt?: Receipt;
  expiresAt: number;
  /** Answers to this version the owner has not reviewed yet. */
  toReview: number;
  /** Emails our service can still send for this project today, after every limit. */
  emailsLeft: number;
}

export interface ClientView {
  state: LoopState;
  snapshot: Snapshot;
  /** Question ids this client has already answered in this version. */
  answered: string[];
  /** Answers the owner has accepted. Signing covers these too. */
  agreed: Agreed[];
  signoff?: Signoff;
  receipt?: Receipt;
  expiresAt: number;
}

export type OwnerAction =
  | { type: "publish"; snapshot: Omit<Snapshot, "version"> }
  | { type: "set-rules"; rules: Rules }
  | { type: "set-client-email"; email: string }
  | { type: "draft-email"; purpose: EmailDraft["purpose"] }
  /** `sent-by`: "service" sends through our mail service, "owner" records that the owner sent it themselves. */
  | { type: "approve-email"; draftId: string; sentBy: "service" | "owner" }
  | { type: "reject-email"; draftId: string }
  | { type: "decide"; proposalId: string; decision: "accepted" | "kept-open" }
  | { type: "stop" };

/*
  HTTP. Keys travel in headers, and in links only after "#", so they never reach a server log.

  POST   /api/projects                 { snapshot }        -> { id, ownerKey, clientKey, view: OwnerView }
  GET    /api/projects/:id             X-Owner-Key         -> OwnerView
  POST   /api/projects/:id/actions     X-Owner-Key         OwnerAction -> OwnerView
  DELETE /api/projects/:id             X-Owner-Key         -> { ok: true }   (everything is erased)
  GET    /api/client/:id               X-Client-Key        -> ClientView
  POST   /api/client/:id/reply         X-Client-Key        ClientReply -> ClientView
  POST   /api/client/:id/signoff       X-Client-Key        { version, name } -> ClientView

  GET    /api/receipt-key                                  -> { key: public JWK or null }

  Errors: { error: code } with 400 invalid, 403 wrong-key, 404 not-found, 409 out-of-date, 410 gone, 413, 429.
  Client link: /#c=<id>.<clientKey>     Owner link: /#p=<id>.<ownerKey>
*/
export const LIMITS = {
  days: 14, points: 60, questions: 30, title: 160, text: 1_000, comment: 2_000, name: 80,
  snapshotBytes: 100_000, projectsPerVisitorDay: 20, emailsPerDayAll: 50,
  emailsPerVisitorDay: 10, emailsPerAddressDay: 5,
} as const;
