import { addUserItem, answerDecision, buildBrief, editItem, removeItem, suggestDecision, withCondition } from "../engine/buildBrief";
import { DECISIONS } from "../engine/decisions";
import type { Brief, ExtractedPoint, ItemType } from "../engine/types";

// The browser counts UTF-16 units with .length, while the server counts code points.
export const MESSAGE_LIMIT = 6000;
export const DRAFT_KEY = "briefready.draft.v1";

type ItemEdit =
  | { type: "rename"; id: string; title: string }
  | { type: "remove"; id: string }
  | { type: "condition"; id: string; condition: string }
  | { type: "add"; itemType: ItemType; title: string };

/** `mine` marks the user's own suggestion, which the client has not agreed to. */
type AnswerEdit = { type: "answer"; id: string; value: string | null; mine?: boolean };
type Edit = ItemEdit | AnswerEdit;

interface Draft {
  message: string;
  points: ExtractedPoint[] | null;
  edits: Edit[];
  reply: string | null;
  documents?: Partial<Record<"Brief" | "Checklist", string>>;
  mode?: "ai" | "rules";
  reason?: string;
  replyBasis?: string;
}

export interface State {
  draft: Draft;
  brief: Brief | null;
  answers: Record<string, string | null>;
  previousDraft: Draft | null;
  notice: string;
}

export type Action = Edit
  | { type: "message"; value: string }
  | { type: "read"; source: string; points: ExtractedPoint[]; mode?: Draft["mode"]; reason?: string }
  | { type: "reply"; value: string | null }
  | { type: "document"; name: "Brief" | "Checklist"; value: string | null }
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

function applyAnswer(brief: Brief, { id, value, mine }: AnswerEdit): Brief {
  if (mine || value === null) return suggestDecision(brief, id, value);
  return answerDecision(brief, id, value);
}

/** An answer that settled one item while the same question waits on another is spent, not "too open". */
function spent(before: Brief, after: Brief, id: string): boolean {
  return after !== before && [...after.questions, ...after.laterQuestions].some((question) => question.id === id);
}

function openDraft(draft: Draft): State {
  let brief = draft.points === null ? null : buildBrief(draft.message, draft.points);
  const answers: State["answers"] = {};
  if (brief) {
    for (const edit of draft.edits) {
      if (edit.type === "answer") {
        const next = applyAnswer(brief, edit);
        if (edit.mine || spent(brief, next, edit.id)) delete answers[edit.id];
        else answers[edit.id] = edit.value;
        brief = next;
      }
      else brief = applyItemEdit(brief, edit);
    }
  }
  if (draft.reply !== null && draft.replyBasis === undefined && brief) {
    draft = { ...draft, replyBasis: JSON.stringify(brief) };
  }
  return { draft, brief, answers, previousDraft: null, notice: "" };
}

export function replyNeedsReview({ brief, draft }: State): boolean {
  return brief !== null && draft.reply !== null && draft.replyBasis !== JSON.stringify(brief);
}

export function initialState(): State {
  return openDraft({ message: "", points: null, edits: [], reply: null });
}

export function reducer(state: State, action: Action): State {
  const { draft, brief } = state;
  switch (action.type) {
    case "message":
      if (brief) return state;
      return { ...state, draft: { ...draft, message: action.value } };
    case "read":
      if (brief || action.source !== draft.message || !action.source.trim() || action.source.length > MESSAGE_LIMIT) return state;
      return { ...openDraft({ ...draft, points: action.points, mode: action.mode, reason: action.reason }), notice: "Your brief is ready." };
    case "reply":
      return { ...state, draft: { ...draft, reply: action.value,
        replyBasis: action.value !== null && brief ? JSON.stringify(brief) : undefined } };
    case "document": {
      const documents = { ...draft.documents };
      if (action.value === null) delete documents[action.name];
      else documents[action.name] = action.value;
      return { ...state, draft: { ...draft, documents } };
    }
    case "new":
      return { ...initialState(), previousDraft: draft, notice: "Ready for a new message." };
    case "undo":
      if (state.previousDraft) return { ...openDraft(state.previousDraft), notice: "Previous draft restored." };
      if (!draft.edits.length) return state;
      return { ...openDraft({ ...draft, edits: draft.edits.slice(0, -1) }), notice: "Last change undone." };
    case "answer":
      if (!brief?.questions.some(({ id }) => id === action.id) || action.value === "") return state;
      {
        const next = applyAnswer(brief, action);
        const { [action.id]: _, ...otherAnswers } = state.answers;
        const moved = next.items.filter((item) => item.place === "clear" &&
          brief.items.some((before) => before.id === item.id && before.place === "waiting"));
        return {
          ...state,
          brief: next,
          draft: { ...draft, edits: [...draft.edits, action] },
          answers: action.mine || (action.value !== null && spent(brief, next, action.id)) ? otherAnswers : { ...state.answers, [action.id]: action.value },
          notice: action.mine ? "Saved as your suggestion. It stays open until they agree."
            : action.value === null ? "Marked as not sure. It stays open."
            : next === brief ? "That answer is still open, so nothing moved. Ask for something more exact."
            : moved.length ? `Now clear: ${moved.map(({ title }) => title).join(", ")}.` : "Answer saved. This item still needs another answer.",
        };
      }
    default: {
      if (!brief || ("id" in action && !brief.items.some(({ id }) => id === action.id))) return state;
      if ("title" in action && !action.title.trim()) return state;
      const next = applyItemEdit(brief, action);
      let notice: string;
      if (action.type === "add") notice = "Item added.";
      else if (action.type === "remove") notice = "Item removed.";
      else if (action.type === "rename") notice = "Item renamed.";
      else notice = action.condition ? "Condition saved." : "Condition removed.";
      const wentUp = next.items.some((item) => item.place !== "waiting" &&
        brief.items.some((before) => before.id === item.id && before.place === "waiting"));
      const wentDown = next.items.some((item) => item.place === "waiting" &&
        brief.items.some((before) => before.id === item.id && before.place !== "waiting"));
      if (wentUp) notice += " It is now clear.";
      if (wentDown) notice += " It is open again.";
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
    case "answer": return DECISIONS.some(({ id }) => id === value.id) &&
      (value.value === null || typeof value.value === "string") &&
      (value.mine === undefined || typeof value.mine === "boolean");
    case "rename": return typeof value.title === "string";
    case "condition": return typeof value.condition === "string";
    case "remove": return true;
    default: return false;
  }
}

export function restoreDraft(raw: string | null): State {
  if (raw === null) return initialState();
  try {
    const value: unknown = JSON.parse(raw);
    if (record(value) && typeof value.message === "string" &&
      (value.points === null || (Array.isArray(value.points) && value.points.every(point) &&
        value.message.trim() && value.message.length <= MESSAGE_LIMIT)) &&
      Array.isArray(value.edits) && value.edits.every(edit) &&
      (value.reply === null || typeof value.reply === "string")) {
      return openDraft({ message: value.message, points: value.points, edits: value.edits, reply: value.reply,
        documents: record(value.documents) ? {
          Brief: typeof value.documents.Brief === "string" ? value.documents.Brief : undefined,
          Checklist: typeof value.documents.Checklist === "string" ? value.documents.Checklist : undefined,
        } : undefined,
        mode: value.mode === "ai" || value.mode === "rules" ? value.mode : undefined,
        reason: typeof value.reason === "string" ? value.reason : undefined,
        replyBasis: typeof value.replyBasis === "string" ? value.replyBasis : undefined });
    }
  } catch {
    return initialState();
  }
  return initialState();
}
