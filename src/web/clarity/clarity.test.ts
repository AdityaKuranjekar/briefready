import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CONSENT_KEY, readConsent, saveConsent, startClarity, stopClarity } from "./clarity";
import { Consent } from "./Consent";

type FakeScript = {
  id: string;
  src: string;
  async: boolean;
  textContent: string;
  removed: boolean;
  remove: () => void;
};

function setupDom(options: {
  consent?: string | null;
  dnt?: string | null;
  gpc?: boolean;
  pathname?: string;
  historyScreen?: string;
} = {}) {
  const store = new Map<string, string>();
  if (options.consent !== undefined && options.consent !== null) {
    store.set(CONSENT_KEY, options.consent);
  }

  const scripts: FakeScript[] = [];

  const head = {
    appendChild(node: FakeScript) {
      scripts.push(node);
      return node;
    },
  };

  const doc = {
    head,
    createElement(tag: string) {
      if (tag !== "script") throw new Error("Unexpected tag: " + tag);
      const el: FakeScript = {
        id: "",
        src: "",
        async: false,
        textContent: "",
        removed: false,
        remove() {
          el.removed = true;
          const idx = scripts.indexOf(el);
          if (idx >= 0) scripts.splice(idx, 1);
        },
      };
      return el;
    },
    getElementById(id: string) {
      return scripts.find((s) => s.id === id) ?? null;
    },
  };

  const win: Record<string, unknown> = {
    location: { pathname: options.pathname ?? "/" },
    history: { state: options.historyScreen ? { screen: options.historyScreen } : null },
  };

  vi.stubGlobal("window", win);
  vi.stubGlobal("document", doc);
  vi.stubGlobal("location", win.location);
  vi.stubGlobal("history", win.history);
  vi.stubGlobal("navigator", {
    doNotTrack: options.dnt ?? null,
    globalPrivacyControl: options.gpc ?? false,
  });
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => { store.set(key, value); },
    removeItem: (key: string) => { store.delete(key); },
  });

  return { scripts, win, store };
}

beforeEach(() => {
  setupDom();
});

afterEach(() => {
  stopClarity();
  vi.unstubAllGlobals();
});

describe("startClarity", () => {
  it("does not load before consent", () => {
    const { scripts } = setupDom();
    expect(startClarity("abcd1234", "home")).toBe(false);
    expect(scripts).toHaveLength(0);
  });

  it("does not load when consent is denied", () => {
    const { scripts } = setupDom({ consent: "deny" });
    expect(startClarity("abcd1234", "home")).toBe(false);
    expect(scripts).toHaveLength(0);
  });

  it("does not load on the wrong screen", () => {
    const { scripts } = setupDom({ consent: "allow" });
    expect(startClarity("abcd1234", "result")).toBe(false);
    expect(startClarity("abcd1234", "reading")).toBe(false);
    expect(startClarity("abcd1234", "q0")).toBe(false);
    expect(scripts).toHaveLength(0);
  });

  it("does not load when history state is not home", () => {
    const { scripts } = setupDom({ consent: "allow", historyScreen: "result" });
    expect(startClarity("abcd1234")).toBe(false);
    expect(scripts).toHaveLength(0);
  });

  it("does not load with Global Privacy Control enabled", () => {
    const { scripts } = setupDom({ consent: "allow", gpc: true });
    expect(startClarity("abcd1234", "home")).toBe(false);
    expect(scripts).toHaveLength(0);
  });

  it("does not load with Do Not Track enabled", () => {
    const { scripts } = setupDom({ consent: "allow", dnt: "1" });
    expect(startClarity("abcd1234", "home")).toBe(false);
    expect(scripts).toHaveLength(0);
  });

  it.each(["", "short", "UPPER123", "bad-id-12", "waytoolongprojectid12345", "abc 1234"])(
    "does not load with a bad project id: %s",
    (badId) => {
      const { scripts } = setupDom({ consent: "allow" });
      expect(startClarity(badId, "home")).toBe(false);
      expect(scripts).toHaveLength(0);
    },
  );

  it("loads the external Clarity script on home after consent", () => {
    const { scripts } = setupDom({ consent: "allow" });
    expect(startClarity("abcd1234", "home")).toBe(true);
    expect(scripts).toHaveLength(1);
    expect(scripts[0]?.src).toBe("https://www.clarity.ms/tag/abcd1234");
    expect(scripts[0]?.async).toBe(true);
    expect(scripts[0]?.textContent).toBe("");
  });

  it("stops Clarity and removes the script tag", () => {
    const { scripts, win } = setupDom({ consent: "allow" });
    expect(startClarity("abcd1234", "home")).toBe(true);
    const spy = vi.fn();
    win.clarity = spy;
    stopClarity();
    expect(spy).toHaveBeenCalledWith("stop");
    expect(scripts).toHaveLength(0);
    expect(win.clarity).toBeUndefined();
  });
});

describe("Consent bar", () => {
  it("shows Allow and No thanks buttons by default", () => {
    setupDom();
    const html = renderToStaticMarkup(createElement(Consent));
    expect(html).toContain("Allow");
    expect(html).toContain("No thanks");
    expect(readConsent()).toBeNull();
  });

  it("remembers the choice and offers a way to change it", () => {
    setupDom();
    saveConsent("deny");
    expect(readConsent()).toBe("deny");
    const html = renderToStaticMarkup(createElement(Consent));
    expect(html).toContain("Change");
  });
});
