import { isEmail } from "../server/mail";
import { LIMITS, type ClientReply, type OwnerAction, type Rules, type Snapshot } from "./types";

export type NewSnapshot = Omit<Snapshot, "version">;

/** Each check returns a clean copy with only the known fields, or throws. */
export class Invalid extends Error {}

type Fields = Record<string, unknown>;

function record(value: unknown, required: string[], optional: string[] = []): Fields {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Invalid();
  const keys = Object.keys(value);
  if (!required.every((key) => keys.includes(key)) || !keys.every((key) => required.includes(key) || optional.includes(key))) throw new Invalid();
  return value as Fields;
}

export function text(value: unknown, max: number, min = 1): string {
  if (typeof value !== "string" || value.length > max || value.trim().length < min) throw new Invalid();
  return value;
}

function list<T>(value: unknown, max: number, item: (entry: unknown) => T): T[] {
  if (!Array.isArray(value) || value.length > max) throw new Invalid();
  return value.map(item);
}

function whole(value: unknown, min: number, max: number): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > max) throw new Invalid();
  return value;
}

function oneOf<T>(value: unknown, allowed: readonly T[]): T {
  if (!allowed.includes(value as T)) throw new Invalid();
  return value as T;
}

function unique<T>(entries: T[], key: (entry: T) => string): T[] {
  if (new Set(entries.map(key)).size !== entries.length) throw new Invalid();
  return entries;
}

const id = (value: unknown) => text(value, LIMITS.name);

export function snapshot(value: unknown): NewSnapshot {
  const given = record(value, ["title", "points", "questions"]);
  return {
    title: text(given.title, LIMITS.title),
    points: unique(list(given.points, LIMITS.points, (entry) => {
      const point = record(entry, ["id", "title", "status"], ["quote"]);
      return {
        id: id(point.id), title: text(point.title, LIMITS.title),
        status: oneOf(point.status, ["confirmed", "unclear", "missing"] as const),
        ...(point.quote === undefined ? {} : { quote: text(point.quote, LIMITS.text, 0) }),
      };
    }), (point) => point.id),
    questions: unique(list(given.questions, LIMITS.questions, (entry) => {
      const question = record(entry, ["id", "decisionId", "ask", "options"]);
      return {
        id: id(question.id), decisionId: id(question.decisionId), ask: text(question.ask, LIMITS.text),
        options: list(question.options, 10, (option) => text(option, LIMITS.title)),
      };
    }), (question) => question.id),
  };
}

function rules(value: unknown): Rules {
  const given = record(value, ["freedom", "dailyEmails", "remindAfterDays", "maxRounds"]);
  return {
    freedom: oneOf(given.freedom, [0, 1, 2] as const),
    dailyEmails: whole(given.dailyEmails, 0, 3),
    remindAfterDays: whole(given.remindAfterDays, 1, LIMITS.days),
    maxRounds: whole(given.maxRounds, 1, 10),
  };
}

export function action(value: unknown): OwnerAction {
  const type = (value as Fields | null)?.type;
  const fields = (...names: string[]) => record(value, ["type", ...names]);
  switch (type) {
    case "publish": return { type, snapshot: snapshot(fields("snapshot").snapshot) };
    case "set-rules": return { type, rules: rules(fields("rules").rules) };
    case "set-client-email": {
      const { email } = fields("email");
      if (typeof email !== "string" || !isEmail(email)) throw new Invalid();
      return { type, email };
    }
    case "draft-email": return { type, purpose: oneOf(fields("purpose").purpose, ["questions", "reminder", "signoff"] as const) };
    case "approve-email": {
      const given = fields("draftId", "sentBy");
      return { type, draftId: id(given.draftId), sentBy: oneOf(given.sentBy, ["service", "owner"] as const) };
    }
    case "reject-email": return { type, draftId: id(fields("draftId").draftId) };
    case "decide": {
      const given = fields("proposalId", "decision");
      return { type, proposalId: id(given.proposalId), decision: oneOf(given.decision, ["accepted", "kept-open"] as const) };
    }
    case "stop": fields(); return { type };
    default: throw new Invalid();
  }
}

export function reply(value: unknown): ClientReply {
  const given = record(value, ["version", "answers"], ["comment"]);
  return {
    version: whole(given.version, 1, Number.MAX_SAFE_INTEGER),
    answers: unique(list(given.answers, LIMITS.questions, (entry) => {
      const answer = record(entry, ["questionId", "text"]);
      return { questionId: id(answer.questionId), text: text(answer.text, LIMITS.text, 0) };
    }), (answer) => answer.questionId),
    ...(given.comment === undefined ? {} : { comment: text(given.comment, LIMITS.comment, 0) }),
  };
}

export function signature(value: unknown): { version: number; name: string } {
  const given = record(value, ["version", "name"]);
  return { version: whole(given.version, 1, Number.MAX_SAFE_INTEGER), name: text(given.name, LIMITS.name).trim() };
}
