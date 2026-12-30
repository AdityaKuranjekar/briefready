import { describe, expect, it } from "vitest";
import { deleteEverythingOnDevice } from "../settings/store";
import {
  EMPTY_TERMS,
  TERMS_KEY,
  clearTerms,
  hasTerms,
  loadTerms,
  parseTerms,
  saveTerms,
  termsLines,
} from "./store";

function memoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() { return map.size; },
    clear() { map.clear(); },
    getItem(key: string) { return map.get(key) ?? null; },
    key(index: number) { return [...map.keys()][index] ?? null; },
    removeItem(key: string) { map.delete(key); },
    setItem(key: string, value: string) { map.set(key, value); },
  };
}

describe("terms store", () => {
  it("starts empty by default and handles corrupt input safely", () => {
    const local = memoryStorage();
    expect(loadTerms(local)).toEqual(EMPTY_TERMS);
    expect(hasTerms(loadTerms(local))).toBe(false);
    expect(parseTerms("{bad json")).toEqual(EMPTY_TERMS);
    expect(parseTerms("[]")).toEqual(EMPTY_TERMS);
  });

  it("saves, loads, formats non-empty lines, and clears terms on this device", () => {
    const local = memoryStorage();
    const saved = saveTerms(
      {
        payment: "  50% upfront, 50% on handover.  ",
        revisions: "Two rounds included.",
        notIncluded: "   ",
      },
      local,
    );
    expect(saved).toEqual({
      payment: "50% upfront, 50% on handover.",
      revisions: "Two rounds included.",
      notIncluded: "",
    });
    expect(loadTerms(local)).toEqual(saved);
    expect(hasTerms(saved)).toBe(true);
    expect(termsLines(saved)).toEqual([
      { label: "Payment", text: "50% upfront, 50% on handover." },
      { label: "Revisions", text: "Two rounds included." },
    ]);

    clearTerms(local);
    expect(local.getItem(TERMS_KEY)).toBeNull();
    expect(loadTerms(local)).toEqual(EMPTY_TERMS);
  });

  it("removes the key when saving all empty fields", () => {
    const local = memoryStorage();
    saveTerms({ payment: "50% now", revisions: "", notIncluded: "" }, local);
    expect(local.getItem(TERMS_KEY)).not.toBeNull();
    saveTerms({ payment: "  ", revisions: "", notIncluded: "" }, local);
    expect(local.getItem(TERMS_KEY)).toBeNull();
  });

  it("is cleared by deleteEverythingOnDevice", () => {
    const local = memoryStorage();
    const session = memoryStorage();
    saveTerms({ payment: "50% now", revisions: "2 rounds", notIncluded: "Hosting" }, local);
    expect(local.getItem(TERMS_KEY)).not.toBeNull();
    deleteEverythingOnDevice(local, session);
    expect(local.getItem(TERMS_KEY)).toBeNull();
  });
});
