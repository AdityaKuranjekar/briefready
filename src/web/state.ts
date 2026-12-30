import { WORD_ID } from "./settings/words";
import { addUserItem, answerDecision, buildBrief, editItem, removeItem, suggestDecision, withCondition } from "../engine/buildBrief";
import { DECISIONS } from "../engine/decisions";
import type { Brief, ExtractedPoint, ItemType, Question, ReadingDetails } from "../engine/types";
import { replyParts, replyString, tasteChoices, type TasteKind } from "../assist/index";
import { choicesFor } from "../assist/choices";
import { parseDetails } from "../extract/proposals";
import { replyText } from "../reply";
import { notices, reply as replyCopy } from "./copy";
import { kindOf, parseCounts, reorder, type Learned, type Snapshot } from "./learn/order";

// The browser counts UTF-16 units with .length, while the server counts code points.
export const MESSAGE_LIMIT = 6000;
export const DRAFT_KEY = "briefready.draft.v1";

type ItemEdit =
  | { type: "rename"; id: string; title: string }
  | { type: "remove"; id: string }
  | { type: "condition"; id: string; condition: string }
  | { type: "add"; itemType: ItemType; title: string };

/** `mine` marks the user's own suggestion, which the client has not agreed to. */
type AnswerEdit = { type: "answer"; id: string; value: string | null; mine?: boolean;
  /** The client gave this answer and the user accepted it, so it settles the question in their words. */
  accepted?: boolean };
/** What goes into the suggested reply: a question the user left out, or an extra one they tapped to add. */
type ReplyEdit = { type: "leave"; id: string } | { type: "ask"; id: string; question: string };
type Edit = ItemEdit | AnswerEdit | ReplyEdit;

interface Draft {
  message: string;
  points: ExtractedPoint[] | null;
  /** What the model said besides its points, such as its own wording of a question. */
  details?: ReadingDetails;
  edits: Edit[];
  reply: string | null;
  documents?: Partial<Record<"Brief" | "Checklist", string>>;
  /** Checklist lines ticked off, kept apart from the text so that ticking never freezes it. */
  ticks?: string[];
  mode?: "ai" | "rules";
  reason?: string;
  replyBasis?: string;
  /** The draft before the client's follow-up was added, so Undo can return to it. */
  before?: Draft;
  /** How many edits came with the follow-up. Undo steps back past these to `before`. */
  base?: number;
  /** The question on screen before the reply. Not set once the reply is showing. */
  step?: number;
  /** They went back to the first screen. The work is kept for Forward. */
  home?: boolean;
  /** The question order learned on this device, as it stood when the message was read. */
  learn?: Snapshot;
}

export interface State {
  draft: Draft;
  brief: Brief | null;
  answers: Record<string, string | null>;
  previousDraft: Draft | null;
  notice: string;
}

type Read = { source: string; points: ExtractedPoint[]; mode?: Draft["mode"]; reason?: string; details?: ReadingDetails };

export type Action = Edit
  | { type: "message"; value: string }
  | ({ type: "read"; learn?: Learned } & Read)
  | { type: "forget" }
  | ({ type: "followup"; answers?: { id: string; value: string }[] } & Read)
  | { type: "back" }
  | { type: "step"; step: number | undefined }
  | { type: "reply"; value: string | null }
  | { type: "document"; name: "Brief" | "Checklist"; value: string | null }
  | { type: "tick"; line: string }
  | { type: "visit"; to: "home" | number | undefined }
  | { type: "undo" }
  | { type: "new" };

export function applyItemEdit(brief: Brief, edit: ItemEdit): Brief {
  switch (edit.type) {
    case "rename": {
      if (brief.items.find(({ id }) => id === edit.id)?.title === edit.title) return brief;
      const renamed = editItem(brief, edit.id, { title: edit.title });
      return { ...renamed, items: renamed.items.map((item) => item.id === edit.id ? { ...item, renamed: true } : item) };
    }
    case "remove": return removeItem(brief, edit.id);
    case "condition": return withCondition(brief, edit.id, edit.condition);
    case "add": return addUserItem(brief, edit.itemType, edit.title);
  }
}

/** A guess at a date or an amount is never suggested to the client. Only what they said counts. */
export const NO_GUESS = new Set(["deadline.date", "budget.range"]);

function applyAnswer(brief: Brief, { id, value, mine, accepted }: AnswerEdit): Brief {
  if (mine || value === null) return suggestDecision(brief, id, mine && NO_GUESS.has(id) ? null : value);
  return answerDecision(brief, id, value, accepted);
}

/** An answer that settled one item while the same question waits on another is spent, not "too open". */
function spent(before: Brief, after: Brief, id: string): boolean {
  return after !== before && [...after.questions, ...after.laterQuestions].some((question) => question.id === id);
}

const isWord = (id: string | undefined) => Boolean(id?.startsWith(WORD_ID));

/** What the client said about each word added in Settings. */
export const wordAnswers = (edits: readonly Edit[]): Record<string, string> => Object.fromEntries(edits.flatMap((edit) =>
  edit.type === "answer" && isWord(edit.id) && edit.value ? [[edit.id, edit.value]] : []));

function openDraft(draft: Draft): State {
  let brief = draft.points === null ? null : buildBrief(draft.message, draft.points, draft.details);
  const answers: State["answers"] = {};
  if (brief) {
    for (const edit of draft.edits) {
      if (edit.type === "leave" || edit.type === "ask" || (edit.type === "answer" && isWord(edit.id))) continue;
      if (edit.type === "answer") {
        const next = applyAnswer(brief, edit);
        if (edit.mine || spent(brief, next, edit.id)) delete answers[edit.id];
        else answers[edit.id] = edit.value;
        brief = next;
      }
      else brief = applyItemEdit(brief, edit);
    }
  }
  if (brief) brief = reorder(brief, draft.learn);
  if (draft.reply !== null && draft.replyBasis === undefined && brief) {
    draft = { ...draft, replyBasis: JSON.stringify(brief) };
  }
  return { draft, brief, answers, previousDraft: null, notice: "" };
}

export function replyNeedsReview({ brief, draft }: State): boolean {
  return brief !== null && draft.reply !== null && draft.replyBasis !== JSON.stringify(brief);
}

export type ReplyLine = { id: string; text: string; question?: Question };

/** The questions the user left out and the extra ones they added, after every edit in order. */
export function replyChoices(edits: Edit[]) {
  const left = new Set<string>();
  const added = new Map<string, string>();
  for (const edit of edits) {
    if (edit.type === "leave") {
      left.add(edit.id);
      added.delete(edit.id);
    } else if (edit.type === "ask") {
      left.delete(edit.id);
      added.set(edit.id, edit.question);
    }
  }
  return { left, added };
}

/** The first of these that the brief holds is the work a look is wanted for. */
const KINDS: [ItemType, TasteKind][] = [["video", "video"], ["writing", "writing"], ["photo", "photo"], ["pages", "web"], ["app", "web"], ["logo", "logo"]];

/** The taste word a look question is about, with choices that fit the work. */
export function tasteFor(brief: Brief, question: Question) {
  if (!/^(?:style|logo)\.reference$/.test(question.id)) return undefined;
  const words = brief.items.filter(({ id, type }) => type === "style" || question.itemIds.includes(id)).flatMap(({ evidence }) => evidence);
  const kind = question.id === "logo.reference" ? "logo" : KINDS.find(([type]) => brief.items.some((item) => item.type === type))?.[1];
  return tasteChoices(brief.source, kind).find(({ start, end }) => words.some((span) => start < span.end && span.start < end));
}

/** A taste word is easier to answer as a choice, so its question offers some. */
function withChoices(brief: Brief, question: Question, text: string): string {
  const taste = tasteFor(brief, question);
  if (!taste) return text;
  return text.replace(question.ask, () => taste.options.length ? replyCopy.taste(taste.word, taste.options) : replyCopy.tasteExample(taste.word));
}

/** The questions worth putting to the freelancer: the brief's own, less any they left out of the reply. */
export function asksFor(brief: Brief, edits: Edit[]): Question[] {
  if (brief.reading && brief.reading.kind !== "request") return [];
  const { left } = replyChoices(edits);
  return brief.questions.filter(({ id }) => !left.has(id));
}

/** What the freelancer last said about a question: words, null for "not sure", undefined for nothing yet. */
export function choiceFor(edits: Edit[], id: string): string | null | undefined {
  for (let at = edits.length - 1; at >= 0; at--) {
    const edit = edits[at]!;
    if (edit.type === "answer" && edit.id === id) return edit.value;
  }
  return undefined;
}

/** A picked date keeps its year: "15 February" alone is a different promise next year. */
export const dayWords = (iso: string) =>
  new Date(iso + "T00:00").toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });

/** How many readings an open question has. It is open, so never fewer than two, and another date is one more. */
export function waysFor(brief: Brief, question: Question): number {
  const { options, date } = choicesFor(question.id, tasteFor(brief, question)?.options);
  return Math.max(2, options.length + (date ? 1 : 0));
}

/** The jobs their message could still mean: every question nothing has been said about, multiplied out. */
export function meaningsLeft(brief: Brief, edits: Edit[]): number {
  return asksFor(brief, edits).filter(({ id }) => !choiceFor(edits, id))
    .reduce((total, question) => total * waysFor(brief, question), 1);
}

/** The checklist with the ticked lines marked. */
export const withTicks = (text: string, ticks: string[]) =>
  text.split("\n").map((line) => line.startsWith("[ ] ") && ticks.includes(line.slice(4)) ? "[x] " + line.slice(4) : line).join("\n");

/** Ticks or unticks one line of a checklist the user has written in themselves. */
export const toggleLine = (text: string, at: number) => text.split("\n")
  .map((line, index) => index !== at ? line : line.startsWith("[x] ") ? "[ ] " + line.slice(4) : "[x] " + line.slice(4)).join("\n");

/** The suggested reply with the user's choices in it, and which of its lines are questions. */
export function composedReply(brief: Brief, edits: Edit[]): { text: string; questions: ReplyLine[] } {
  const engine = replyText(brief);
  const all = [...brief.questions, ...brief.laterQuestions];
  const parts = replyParts(engine, all);
  const { left, added } = replyChoices(edits);
  const asked = parts.questions.map(({ id, text }) => {
    const question = all.find((entry) => entry.id === id)!;
    return { id, question, text: withChoices(brief, question, text) };
  });
  const kept: ReplyLine[] = [...asked, ...[...added].map(([id, text]) => ({ id, text }))].filter(({ id }) => !left.has(id));
  const same = kept.length === parts.questions.length && kept.every(({ id, text }, index) =>
    parts.questions[index]!.id === id && parts.questions[index]!.text === text);
  if (same || !engine) return { text: engine, questions: asked };
  // With nothing asked so far, the added question needs its own introduction.
  const frame = parts.questions.length ? parts
    : { ...parts, before: [...parts.before, ""], heading: replyCopy.askHeading, numbered: true };
  return { text: replyString({ ...frame, questions: kept }), questions: kept };
}

export function initialState(): State {
  return openDraft({ message: "", points: null, edits: [], reply: null });
}

/** Item ids can move when the message grows, so item edits follow the words they were made on. */
function carried(draft: Draft, next: Brief): Edit[] {
  const old = buildBrief(draft.message, draft.points ?? [], draft.details);
  return draft.edits.flatMap((edit): Edit[] => {
    if (edit.type === "answer" || edit.type === "add" || !edit.id.startsWith("client-")) return [edit];
    const item = old.items.find(({ id }) => id === edit.id);
    const match = item && next.items.find(({ type, evidence }) =>
      type === item.type && evidence[0]?.start === item.evidence[0]?.start);
    return match ? [{ ...edit, id: match.id }] : [];
  });
}

export function reducer(state: State, action: Action): State {
  const { draft, brief } = state;
  switch (action.type) {
    case "message":
      if (!brief) return { ...state, draft: { ...draft, message: action.value } };
      if (!draft.home || action.value === draft.message) return state;
      // Changing the message on the first screen starts over, and Undo brings the old work back.
      return { ...initialState(), previousDraft: { ...draft, home: undefined },
        draft: { message: action.value, points: null, edits: [], reply: null } };
    case "read":
      if (brief || action.source !== draft.message || !action.source.trim() || action.source.length > MESSAGE_LIMIT) return state;
      {
        const kind = action.learn && kindOf(buildBrief(action.source, action.points, action.details));
        const learn = kind ? { kind, counts: action.learn![kind] ?? {} } : undefined;
        const read = openDraft({ ...draft, ...(learn && { learn }), points: action.points, details: action.details, mode: action.mode, reason: action.reason, step: undefined });
        return asksFor(read.brief!, []).length ? { ...read, draft: { ...read.draft, step: 0 } } : read;
      }
    case "forget": {
      if (!draft.learn) return state;
      return { ...openDraft({ ...draft, learn: { ...draft.learn, counts: {} } }), previousDraft: state.previousDraft };
    }
    case "step":
      if (!brief) return state;
      return { ...state, notice: "", draft: { ...draft,
        step: action.step !== undefined && action.step >= 0 && action.step < asksFor(brief, draft.edits).length ? action.step : undefined } };
    case "followup": {
      if (!brief || !action.source.startsWith(draft.message) || action.source.length > MESSAGE_LIMIT) return state;
      const { source, points, details, mode, reason } = action;
      let edits = carried(draft, buildBrief(source, points, details));
      const follow = (): Draft => ({ message: source, points, details, mode, reason, edits, reply: null, ticks: draft.ticks, ...(draft.learn && { learn: draft.learn }), before: draft, base: edits.length });
      const reread = openDraft(follow()).brief!;
      const stillOpen = new Set([...reread.questions, ...reread.laterQuestions].map(({ id }) => id));
      // Their words close what they plainly answer. Everything else stays open.
      const found = (action.answers ?? []).filter(({ id }) => stillOpen.has(id));
      const answered = new Set((action.answers ?? []).map(({ id }) => id));
      edits = [...edits.filter((edit) => !(edit.type === "ask" && answered.has(edit.id))),
        ...found.map(({ id, value }): Edit => ({ type: "answer", id, value }))];
      const next = openDraft(follow());
      const left = composedReply(next.brief!, edits).questions.length;
      return { ...next, notice: found.length
        ? notices.answered(found.map(({ value }) => value), left) : notices.answerAdded };
    }
    case "back":
      return { ...initialState(), draft: { message: draft.message, points: null, edits: [], reply: null } };
    case "leave":
    case "ask":
      if (!brief) return state;
      return { ...state, draft: { ...draft, edits: [...draft.edits, action] },
        notice: action.type === "leave" ? notices.leftOut : notices.asked };
    case "reply":
      return { ...state, draft: { ...draft, reply: action.value,
        replyBasis: action.value !== null && brief ? JSON.stringify(brief) : undefined } };
    case "document": {
      const documents = { ...draft.documents };
      if (action.value === null) delete documents[action.name];
      else documents[action.name] = action.value;
      return { ...state, draft: { ...draft, documents } };
    }
    case "visit": {
      if (!brief) return state;
      if (action.to === "home") return { ...state, draft: { ...draft, home: true } };
      const step = action.to !== undefined && action.to < asksFor(brief, draft.edits).length ? action.to : undefined;
      return { ...state, notice: "", draft: { ...draft, home: undefined, step } };
    }
    case "tick": {
      const ticks = draft.ticks ?? [];
      return { ...state, draft: { ...draft, ticks: ticks.includes(action.line)
        ? ticks.filter((line) => line !== action.line) : [...ticks, action.line] } };
    }
    case "new":
      return { ...initialState(), previousDraft: draft, notice: notices.fresh };
    case "undo":
      if (state.previousDraft) return { ...openDraft(state.previousDraft), notice: notices.previous };
      if (draft.before && draft.edits.length <= (draft.base ?? 0)) {
        return { ...openDraft(draft.before), notice: notices.answerRemoved };
      }
      if (!draft.edits.length) return state;
      return { ...openDraft({ ...draft, edits: draft.edits.slice(0, -1) }), notice: notices.undone };
    case "answer":
      // The page adds these questions itself, so only the answer is kept here.
      if (brief && isWord(action.id)) return !action.value?.trim() ? state
        : { ...state, draft: { ...draft, edits: [...draft.edits.filter((edit) => !("id" in edit) || edit.id !== action.id), { type: "answer", id: action.id, value: action.value }] } };
      if (!brief?.questions.some(({ id }) => id === action.id) || action.value === "") return state;
      {
        const applied = applyAnswer(brief, action);
        const next = applied === brief ? brief : reorder(applied, draft.learn);
        const { [action.id]: _, ...otherAnswers } = state.answers;
        const moved = next.items.filter((item) => item.place === "clear" &&
          brief.items.some((before) => before.id === item.id && before.place === "waiting"));
        return {
          ...state,
          brief: next,
          draft: { ...draft, edits: [...draft.edits, action] },
          answers: action.mine || (action.value !== null && spent(brief, next, action.id)) ? otherAnswers : { ...state.answers, [action.id]: action.value },
          notice: action.mine ? notices.suggested
            : action.value === null ? notices.unsure
            : next === brief ? notices.stillOpen
            : moved.length ? notices.nowClear(moved.map(({ title }) => title).join(", ")) : notices.needsMore,
        };
      }
    default: {
      if (!brief || ("id" in action && !brief.items.some(({ id }) => id === action.id))) return state;
      if ("title" in action && !action.title.trim()) return state;
      const next = reorder(applyItemEdit(brief, action), draft.learn);
      let notice: string;
      if (action.type === "add") notice = notices.added;
      else if (action.type === "remove") notice = notices.removed;
      else if (action.type === "rename") notice = notices.renamed;
      else notice = action.condition ? notices.condition : notices.noCondition;
      const wentUp = next.items.some((item) => item.place !== "waiting" &&
        brief.items.some((before) => before.id === item.id && before.place === "waiting"));
      const wentDown = next.items.some((item) => item.place === "waiting" &&
        brief.items.some((before) => before.id === item.id && before.place !== "waiting"));
      if (wentUp) notice += notices.isClear;
      if (wentDown) notice += notices.isOpen;
      return { ...state, brief: next, draft: { ...draft, edits: [...draft.edits, action] }, notice };
    }
  }
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function itemType(value: unknown): value is ItemType {
  return DECISIONS.some(({ type }) => type === value);
}

function point(value: unknown): value is ExtractedPoint {
  return record(value) && itemType(value.type) &&
    typeof value.title === "string" && typeof value.quote === "string" &&
    Array.isArray(value.settles) && value.settles.every((answer: unknown) =>
      record(answer) && typeof answer.decisionId === "string" && typeof answer.quote === "string");
}

function edit(value: unknown): value is Edit {
  if (!record(value)) return false;
  if (value.type === "add") return itemType(value.itemType) && typeof value.title === "string";
  if (typeof value.id !== "string") return false;
  switch (value.type) {
    case "answer": return (isWord(value.id) || DECISIONS.some(({ id }) => id === value.id)) &&
      (value.value === null || typeof value.value === "string") &&
      (value.mine === undefined || typeof value.mine === "boolean");
    case "rename": return typeof value.title === "string";
    case "condition": return typeof value.condition === "string";
    case "remove":
    case "leave": return true;
    case "ask": return typeof value.question === "string";
    default: return false;
  }
}

function parseDraft(value: unknown): Draft | null {
  if (!(record(value) && typeof value.message === "string" &&
    (value.points === null || (Array.isArray(value.points) && value.points.every(point) &&
      value.message.trim() && value.message.length <= MESSAGE_LIMIT)) &&
    Array.isArray(value.edits) && value.edits.every(edit) &&
    (value.reply === null || typeof value.reply === "string"))) return null;
  const before = value.before === undefined ? null : parseDraft(value.before);
  return { message: value.message, points: value.points,
    details: value.details === undefined ? undefined : parseDetails(value.details), edits: value.edits, reply: value.reply,
    documents: record(value.documents) ? {
      Brief: typeof value.documents.Brief === "string" ? value.documents.Brief : undefined,
      Checklist: typeof value.documents.Checklist === "string" ? value.documents.Checklist : undefined,
    } : undefined,
    ...(value.home === true && { home: true }),
    ...(record(value.learn) && typeof value.learn.kind === "string" && { learn: { kind: value.learn.kind, counts: parseCounts(value.learn.counts) } }),
    ...(Array.isArray(value.ticks) && { ticks: value.ticks.filter((line: unknown) => typeof line === "string") as string[] }),
    mode: value.mode === "ai" || value.mode === "rules" ? value.mode : undefined,
    reason: typeof value.reason === "string" ? value.reason : undefined,
    replyBasis: typeof value.replyBasis === "string" ? value.replyBasis : undefined,
    ...(typeof value.step === "number" && Number.isInteger(value.step) && value.step >= 0 && { step: value.step }),
    ...(before && { before, base: typeof value.base === "number" ? value.base : 0 }) };
}

/** What this browser keeps. Work left by typing a new message stays until that message is read. */
export const savedDraft = ({ draft, previousDraft }: State): string =>
  JSON.stringify(draft.points === null && previousDraft?.points ? { ...draft, previous: previousDraft } : draft);

export function restoreDraft(raw: string | null): State {
  if (raw === null) return initialState();
  try {
    const saved: unknown = JSON.parse(raw);
    const draft = parseDraft(saved);
    if (!draft) return initialState();
    const previousDraft = draft.points === null && record(saved) ? parseDraft(saved.previous) : null;
    return { ...openDraft(draft), ...(previousDraft?.points && { previousDraft }) };
  } catch {
    return initialState();
  }
}
