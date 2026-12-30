import { mask } from "../../privacy/mask";
import { hideExtra, unhideExtra } from "./Hidden";

const KEY = "briefready.hide.v1";
/** Settings and the paste box both edit these words, so each hears when the other saves. */
export const WORDS_CHANGED = "briefready.words";

/** The extra words to hide. They stay in this tab only. */
export function loadExtra(): string {
  try { return sessionStorage.getItem(KEY) ?? ""; } catch { return ""; }
}
export function saveExtra(words: string): void {
  try { sessionStorage.setItem(KEY, words); dispatchEvent(new Event(WORDS_CHANGED)); } catch { /* They still work until the page closes. */ }
}

/** Puts the hidden words back in every piece of text of an answer. */
export function putBack<T>(value: T, entries: Parameters<typeof unhideExtra>[1]): T {
  if (typeof value === "string") return unhideExtra(value, entries) as T;
  if (Array.isArray(value)) return value.map((item) => putBack(item, entries)) as T;
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, putBack(item, entries)])) as T;
  return value;
}

/** Runs one request with the words hidden, and gives the answer back with them in place. */
export async function withHidden<T>(text: string, words: string, ask: (text: string) => Promise<T>): Promise<T> {
  const { text: safe, entries } = hideExtra(text, words);
  return putBack(await ask(safe), entries);
}

/** For text that leaves this device for good: private details and the chosen words are both hidden. */
export function hideAll(text: string, words = loadExtra()): string {
  return hideExtra(mask(text).text, words).text.replace(/\[HIDDEN_\d+\]/g, "[hidden]");
}
