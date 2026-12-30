import { afterEach, beforeEach, expect, test } from "vitest";
import { buildBrief } from "../../engine/buildBrief";
import { extractWithRules } from "../../extract/rules";
import { briefText, replyText } from "../../reply";
import { deleteEverythingOnDevice } from "../settings/store";
import { asksFor, composedReply, initialState, reducer, restoreDraft, savedDraft, type State } from "../state";
import { LEARN_KEY, choicesIn, kindOf, learnFrom, loadLearned, reorder, saveLearned, whyMoved, type Counts, type Learned } from "./order";

const kept = new Map<string, string>();
beforeEach(() => {
  kept.clear();
  globalThis.localStorage = {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, value),
    removeItem: (key: string) => void kept.delete(key),
    key: (at: number) => [...kept.keys()][at] ?? null,
    get length() { return kept.size; },
    clear: () => kept.clear(),
  };
});
afterEach(() => { delete (globalThis as { localStorage?: Storage }).localStorage; });

const read = (source: string, learn?: Learned): State => reducer(reducer(initialState(), { type: "message", value: source }),
  { type: "read", source, points: extractWithRules(source), learn });
const plain = (source: string) => buildBrief(source, extractWithRules(source));
const LOGO = "Hi, I need a logo for my new bakery. Something modern. Need it soon.";
const skippedThrice = (id: string): Counts => ({ [id]: { kept: 0, skipped: 3 } });
const ids = (list: readonly { id: string }[]) => list.map(({ id }) => id);
const everyId = (brief: ReturnType<typeof plain>) => ids([...brief.questions, ...brief.laterQuestions]);

test("nothing moves before three choices", () => {
  const brief = plain(LOGO);
  const two = { kind: "logo", counts: { [brief.questions[0]!.id]: { kept: 0, skipped: 2 } } };
  expect(ids(reorder(brief, two).questions)).toEqual(ids(brief.questions));
});

test("a skipped cheap question moves down, the count asked stays and nothing is lost", () => {
  const brief = plain(LOGO);
  const cheap = brief.questions.find(({ rework }) => rework < 3)!;
  const next = reorder(brief, { kind: "logo", counts: skippedThrice(cheap.id) });
  expect(next.questions).toHaveLength(brief.questions.length);
  expect(everyId(next).sort()).toEqual(everyId(brief).sort());
  expect(everyId(next).indexOf(cheap.id)).toBeGreaterThan(everyId(brief).indexOf(cheap.id));
  expect(whyMoved(next, ids(next.questions), "logo")).toContain("logo work");
});

test("a question of rework cost 3 is never passed by a cheaper one", () => {
  const brief = plain(LOGO);
  const all = [...brief.questions, ...brief.laterQuestions];
  for (const costly of all.filter(({ rework }) => rework === 3)) {
    const next = reorder(brief, { kind: "logo", counts: skippedThrice(costly.id) });
    const cheaperAbove = (list: typeof all) => list.slice(0, list.findIndex(({ id }) => id === costly.id)).filter(({ rework }) => rework < 3).length;
    expect(cheaperAbove([...next.questions, ...next.laterQuestions])).toBeLessThanOrEqual(cheaperAbove(all));
  }
});

test("the ask screen, the reply and the copied text use one order", () => {
  const first = plain(LOGO).questions.find(({ rework }) => rework < 3)!;
  const state = read(LOGO, { logo: skippedThrice(first.id) });
  const brief = state.brief!;
  expect(ids(brief.questions)).not.toEqual(ids(plain(LOGO).questions));
  const asks = ids(asksFor(brief, state.draft.edits));
  const reply = ids(composedReply(brief, state.draft.edits).questions);
  expect(reply).toEqual(asks.filter((id) => reply.includes(id)));
  const places = brief.questions.filter(({ id }) => reply.includes(id)).map(({ ask }) => replyText(brief).indexOf(ask));
  expect(places).toEqual([...places].sort((a, b) => a - b));
  const copied = briefText(brief);
  const inBrief = brief.questions.filter(({ id }) => id !== "approval.who").map(({ ask }) => copied.lastIndexOf(ask));
  expect(inBrief).toEqual([...inBrief].sort((a, b) => a - b));
  expect(restoreDraft(savedDraft(state)).brief).toEqual(brief);
  expect(reducer(state, { type: "forget" }).brief!.questions).toEqual(plain(LOGO).questions);
});

test("counts follow choices, take back an undo and ignore a client's answer", () => {
  const leave = { type: "leave", id: "logo.use" };
  const unsure = { type: "answer", id: "logo.reference", value: null };
  const one = learnFrom({}, "logo", [], [leave, unsure]);
  expect(one.logo).toEqual({ "logo.use": { kept: 0, skipped: 1 }, "logo.reference": { kept: 1, skipped: 0 } });
  expect(learnFrom(one, "logo", [leave, unsure], [leave]).logo!["logo.reference"]).toEqual({ kept: 0, skipped: 0 });
  expect(choicesIn([unsure, { type: "answer", id: "logo.reference", value: "Blue" }]).get("logo.reference")).toBe("kept");
  expect(choicesIn([{ type: "leave", id: "also" }]).size).toBe(0);
});

test("only counts are stored, and deleting everything clears them", () => {
  saveLearned(learnFrom({}, "logo", [], [{ type: "answer", id: "logo.use", value: "secret words", mine: true }]));
  expect(kept.get(LEARN_KEY)).not.toContain("secret");
  deleteEverythingOnDevice(localStorage, undefined);
  expect(loadLearned()).toEqual({});
});

/** Made up: ten logo requests and a chooser who never wants to ask where it will be used or what it should look like. */
const BRIEFS = [
  LOGO,
  "We need a logo for our cafe, something simple. Please send it quickly.",
  "Can you design a logo for my yoga studio? I want it to look elegant.",
  "Need a new logo for a tuition centre. Keep it professional.",
  "Please make a logo for our pet shop, something fun and clean.",
  "I want a logo for my clothing brand. It should feel premium.",
  "Looking for a logo for our dental clinic, modern and calm.",
  "Design a logo for my travel agency, we need it soon.",
  "We want a logo for a juice bar. Something fresh.",
  "Need a logo for my photography page, minimal please.",
];
const SKIPS = new Set(["logo.use", "logo.reference"]);

test("simulation: skips in the first five briefs and the next five", () => {
  const skips = BRIEFS.map((source) => {
    let state = read(source, loadLearned());
    let count = 0;
    const kind = state.draft.learn!.kind;
    for (const { id } of asksFor(state.brief!, state.draft.edits)) {
      const next = reducer(state, SKIPS.has(id) ? { type: "leave", id } : { type: "answer", id, value: null });
      if (SKIPS.has(id)) count++;
      saveLearned(learnFrom(loadLearned(), kind, state.draft.edits, next.draft.edits));
      state = next;
    }
    return { count, kind: kindOf(state.brief!) };
  });
  const sum = (list: typeof skips) => list.reduce((total, each) => total + each.count, 0);
  const first = sum(skips.slice(0, 5)), second = sum(skips.slice(5));
  console.log(`SIMULATION first five skips: ${first}, next five skips: ${second}, per brief: ${skips.map(({ count, kind }) => kind + ":" + count).join(" ")}`);
  expect(second).toBeLessThan(first);
});
