import { DECISIONS } from "../../engine/decisions";
import type { Brief, ItemType, Question } from "../../engine/types";

/** Counts only, kept on this device. No message text ever goes in here. */
export interface Count { kept: number; skipped: number }
export type Counts = Record<string, Count>;
export type Learned = Record<string, Counts>;
export type Choice = "kept" | "skipped";
/** The work of one draft and the counts as they stood when it was read, so the order holds still while they choose. */
export interface Snapshot { kind: string; counts: Counts }
export type Moved = "asked-more" | "made-room" | "skipped-often";
export type Ordered = Brief & { moved?: Record<string, Moved> };

export const LEARN_KEY = "briefready.learn.v1";
const NEEDED = 3;
const KINDS: [ItemType, string][] = [["video", "video"], ["writing", "writing"], ["photo", "photo"], ["pages", "web"], ["app", "web"], ["logo", "logo"]];
const known = new Set(DECISIONS.map(({ id }) => id));
/** The engine leaves these out of its questions on purpose, so learning never brings them in. */
const notPromoted = new Set(["approval.who", "upkeep.who"]);

export const kindOf = (brief: Brief): string =>
  KINDS.find(([type]) => brief.items.some((item) => item.type === type))?.[1] ?? "other";

const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const whole = (value: unknown) => typeof value === "number" && Number.isInteger(value) && value > 0 ? value : 0;

export function parseCounts(value: unknown): Counts {
  if (!record(value)) return {};
  return Object.fromEntries(Object.entries(value).flatMap(([id, count]) =>
    known.has(id) && record(count) ? [[id, { kept: whole(count.kept), skipped: whole(count.skipped) }]] : []));
}

export function loadLearned(): Learned {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(LEARN_KEY) ?? "{}");
    return record(saved) ? Object.fromEntries(Object.entries(saved).map(([kind, counts]) => [kind, parseCounts(counts)])) : {};
  } catch {
    return {};
  }
}

export function saveLearned(learned: Learned): void {
  try { localStorage.setItem(LEARN_KEY, JSON.stringify(learned)); } catch { /* The order just stays as it was. */ }
}

export function forgetLearned(): void {
  try { localStorage.removeItem(LEARN_KEY); } catch { /* Nothing was kept. */ }
}

type Edit = { type: string; id?: string; value?: string | null; mine?: boolean };
/** A date or an amount cannot be suggested, so typing it is the only way to say "I know this". */
const typedOnly = new Set(["deadline.date", "budget.range"]);

/** One choice per question per draft, the latest one. A client's answer is not a choice of the freelancer's. */
export function choicesIn(edits: readonly Edit[]): Map<string, Choice> {
  const choices = new Map<string, Choice>();
  for (const { type, id, value, mine } of edits) {
    if (!id || !known.has(id)) continue;
    if (type === "leave") choices.set(id, "skipped");
    else if (type === "answer" && value === null) choices.set(id, "kept");
    else if (type === "answer" && (mine || typedOnly.has(id))) choices.set(id, "skipped");
  }
  return choices;
}

/** Adds what changed between two versions of one draft. An undone choice is taken back. */
export function learnFrom(learned: Learned, kind: string, before: readonly Edit[], after: readonly Edit[]): Learned {
  const old = choicesIn(before), now = choicesIn(after);
  const changed = [...new Set([...old.keys(), ...now.keys()])].filter((id) => old.get(id) !== now.get(id));
  if (!changed.length) return learned;
  const counts = { ...learned[kind] };
  for (const id of changed) {
    const count = { kept: 0, skipped: 0, ...counts[id] };
    const was = old.get(id), is = now.get(id);
    if (was) count[was] = Math.max(0, count[was] - 1);
    if (is) count[is]++;
    counts[id] = count;
  }
  return { ...learned, [kind]: counts };
}

/** Above 0 they usually ask it, below 0 they usually skip it. Under three choices it stays put. */
function lean(counts: Counts, id: string): number {
  const { kept = 0, skipped = 0 } = counts[id] ?? {};
  return kept + skipped < NEEDED ? 0 : (kept - skipped) / (kept + skipped);
}

/**
 * Reorders the questions of a built brief. The same number is asked and the rest stay listed, so nothing is hidden.
 * A question with rework cost 3 is never passed by a cheaper one.
 */
export function reorder(brief: Brief, snapshot?: Snapshot): Ordered {
  const { moved: _, ...plain } = brief as Ordered;
  if (!snapshot) return plain;
  const { counts } = snapshot;
  const asked = brief.questions.length;
  const before = [...brief.questions, ...brief.laterQuestions];
  const stays = ({ id }: Question, at: number) => at >= asked && (notPromoted.has(id) || Boolean(brief.notAsked?.[id]));
  const list = before.filter((question, at) => !stays(question, at));
  for (let swapped = true; swapped;) {
    swapped = false;
    for (let at = 1; at < list.length; at++) {
      const above = list[at - 1]!, below = list[at]!;
      if (lean(counts, below.id) <= lean(counts, above.id) || (above.rework === 3 && below.rework < 3)) continue;
      [list[at - 1], list[at]] = [below, above];
      swapped = true;
    }
  }
  const questions = list.slice(0, asked);
  if (questions.every((question, at) => question === brief.questions[at])) return plain;
  const moved: Record<string, Moved> = {};
  list.forEach((question, at) => {
    const was = before.indexOf(question);
    if (at < was) moved[question.id] = lean(counts, question.id) > 0 ? "asked-more" : "made-room";
    else if (at > was && lean(counts, question.id) < 0) moved[question.id] = "skipped-often";
  });
  const laterQuestions = [...list.slice(asked), ...before.filter(stays)];
  return { ...plain, questions, laterQuestions, moved };
}

const workNames: Record<string, string> = { video: "video work", writing: "writing work", photo: "photo work", web: "website work", logo: "logo work" };

/** One line saying why the order changed, or nothing when it did not. */
export function whyMoved(brief: Ordered, asked: readonly string[], kind: string): string {
  const moved = brief.moved ?? {};
  const work = workNames[kind] ?? "this kind of work";
  const reasons: Record<Moved, string> = {
    "asked-more": `Moved up because you usually ask this for ${work}.`,
    "made-room": `Moved up because you usually skip another question for ${work}.`,
    "skipped-often": `Moved down because you usually skip this for ${work}.`,
  };
  const at = asked.findIndex((id) => moved[id]);
  if (at >= 0) return `Question ${at + 1}: ${reasons[moved[asked[at]!]!]}`;
  const out = brief.laterQuestions.find(({ id }) => moved[id] === "skipped-often");
  return out ? `"${out.question}" ${reasons["skipped-often"]} It is still open in the brief.` : "";
}
