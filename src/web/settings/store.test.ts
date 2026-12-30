import { describe, expect, it } from "vitest";
import {
  DEFAULT_SETTINGS,
  SETTINGS_KEY,
  TAB_KEY,
  deleteEverythingOnDevice,
  loadSettings,
  loadTabKey,
  ownKeyHeaders,
  parseSettings,
  parseUnclearWords,
  saveSettings,
  saveTabKey,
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

describe("settings store", () => {
  it("falls back to safe defaults on corrupt or missing input", () => {
    expect(parseSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings("{bad json")).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings(JSON.stringify({ workKind: "mars", theme: "neon", countryCode: "+91abc" }))).toEqual({
      ...DEFAULT_SETTINGS,
      countryCode: "91",
    });
  });

  it("saves and restores valid settings without storing API keys in localStorage", () => {
    const local = memoryStorage();
    const saved = saveSettings(
      {
        workKind: "shop",
        extraUnclear: ["quick", "simple", "quick"],
        emailSignature: "Thanks, Sam",
        countryCode: "+91",
        slackUrl: "https://hooks.slack.com/services/T1/B1/X1",
        discordUrl: "https://discord.com/api/webhooks/123456/token",
        theme: "dark",
      },
      local,
    );
    expect(saved.workKind).toBe("shop");
    expect(saved.countryCode).toBe("91");
    expect(saved.extraUnclear).toEqual(["quick", "simple"]);
    expect(loadSettings(local)).toEqual(saved);
    expect(local.getItem(SETTINGS_KEY)).toContain("Thanks, Sam");
    expect(local.getItem(TAB_KEY)).toBeNull();
  });

  it("keeps own AI key in sessionStorage only and builds headers", () => {
    const session = memoryStorage();
    saveTabKey({ provider: "adaption", apiKey: "adp_test_12345678" }, session);
    expect(loadTabKey(session)).toEqual({ provider: "adaption", apiKey: "adp_test_12345678" });
    expect(ownKeyHeaders(loadTabKey(session))).toEqual({
      "X-Own-Key": "adp_test_12345678",
      "X-Own-Provider": "adaption",
    });

    saveTabKey({ provider: "gemini", apiKey: "   " }, session);
    expect(session.getItem(TAB_KEY)).toBeNull();
    expect(ownKeyHeaders(loadTabKey(session))).toEqual({});
  });

  it("parses extra unclear words cleanly", () => {
    expect(parseUnclearWords("soon, ASAP\nquick, asap, ")).toEqual(["soon", "ASAP", "quick"]);
  });

  it("deletes all BriefReady keys from both storages", () => {
    const local = memoryStorage();
    const session = memoryStorage();
    local.setItem(SETTINGS_KEY, "{}");
    local.setItem("briefready.draft.v1", "{}");
    local.setItem("unrelated.key", "keep");
    session.setItem(TAB_KEY, "{}");

    deleteEverythingOnDevice(local, session);
    expect(local.getItem(SETTINGS_KEY)).toBeNull();
    expect(local.getItem("briefready.draft.v1")).toBeNull();
    expect(local.getItem("unrelated.key")).toBe("keep");
    expect(session.getItem(TAB_KEY)).toBeNull();
  });
});
