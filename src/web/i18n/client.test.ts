import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { ClientView, Snapshot } from "../../loop/types";
import { ClientForm, ClientPage } from "../loop/ClientPage";
import { Points } from "../loop/Parts";
import {
  CLIENT_COPY,
  CLIENT_LANG_KEY,
  clientKeptText,
  clientProblemText,
  formatClientDay,
  loadClientLang,
  parseClientLang,
  saveClientLang,
} from "./client";
import { LanguageSwitch } from "./LanguageSwitch";

function memoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.get(key) ?? null;
    },
    key(index: number) {
      return [...map.keys()][index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, value);
    },
  };
}

const snapshot: Snapshot = {
  version: 2,
  title: "Cafe website",
  points: [
    { id: "a", title: "Menu page", status: "confirmed", quote: "a menu page" },
    { id: "b", title: "Payments", status: "unclear", quote: "maybe payments" },
    { id: "c", title: "Hosting", status: "missing" },
  ],
  questions: [{ id: "q1", decisionId: "q1", ask: "Which pages?", options: ["Home", "Menu"] }],
};

const waitingView: ClientView = {
  state: "waiting",
  snapshot,
  answered: [], agreed: [],
  expiresAt: Date.UTC(2027, 0, 13),
};

const no = () => {};

describe("client i18n dictionary", () => {
  it("has matching keys in English and Hindi with non-empty strings and no em dashes", () => {
    const enKeys = Object.keys(CLIENT_COPY.en).sort();
    const hiKeys = Object.keys(CLIENT_COPY.hi).sort();
    expect(hiKeys).toEqual(enKeys);
    expect(Object.keys(CLIENT_COPY.hi.status).sort()).toEqual(Object.keys(CLIENT_COPY.en.status).sort());
    expect(Object.keys(CLIENT_COPY.hi.problems).sort()).toEqual(Object.keys(CLIENT_COPY.en.problems).sort());

    const collectStrings = (obj: Record<string, unknown>): string[] => {
      const out: string[] = [];
      for (const value of Object.values(obj)) {
        if (typeof value === "string") out.push(value);
        else if (typeof value === "object" && value !== null) out.push(...collectStrings(value as Record<string, unknown>));
      }
      return out;
    };

    const enStrings = collectStrings(CLIENT_COPY.en as unknown as Record<string, unknown>);
    const hiStrings = collectStrings(CLIENT_COPY.hi as unknown as Record<string, unknown>);
    for (const text of [...enStrings, ...hiStrings]) {
      expect(text.trim().length).toBeGreaterThan(0);
      expect(text).not.toContain("\u2014");
    }
    for (const text of hiStrings) {
      expect(text).toMatch(/[\u0900-\u097F]/);
    }
  });

  it("translates every status problem code and fallback", () => {
    for (const code of [0, 400, 403, 404, 409, 410, 413, 429, 500]) {
      const en = clientProblemText(code, "en");
      const hi = clientProblemText(code, "hi");
      expect(en.length).toBeGreaterThan(0);
      expect(hi).toMatch(/[\u0900-\u097F]/);
      expect(hi).not.toBe(en);
    }
  });

  it("formats dates and retention copy in both languages", () => {
    const at = Date.UTC(2027, 0, 13);
    expect(formatClientDay(at, "en")).toContain("2027");
    expect(formatClientDay(at, "hi")).toContain("2027");
    expect(clientKeptText("en", at)).toContain("14 days");
    expect(clientKeptText("hi", at)).toContain("14");
    expect(clientKeptText("hi")).toMatch(/[\u0900-\u097F]/);
  });
});

describe("language persistence", () => {
  it("parses valid language codes and falls back to English", () => {
    expect(parseClientLang("hi")).toBe("hi");
    expect(parseClientLang("en")).toBe("en");
    expect(parseClientLang("fr")).toBe("en");
    expect(parseClientLang(null)).toBe("en");
  });

  it("saves and loads the chosen language in storage", () => {
    const storage = memoryStorage();
    expect(loadClientLang(storage)).toBe("en");
    saveClientLang("hi", storage);
    expect(storage.getItem(CLIENT_LANG_KEY)).toBe("hi");
    expect(loadClientLang(storage)).toBe("hi");
    saveClientLang("en", storage);
    expect(loadClientLang(storage)).toBe("en");
  });

  it("handles broken storage without throwing", () => {
    const broken = {
      getItem() {
        throw new Error("denied");
      },
      setItem() {
        throw new Error("denied");
      },
    } as unknown as Storage;
    expect(loadClientLang(broken)).toBe("en");
    expect(saveClientLang("hi", broken)).toBe("hi");
  });
});

describe("LanguageSwitch", () => {
  it("marks the active language with aria-pressed and lang attributes", () => {
    const enHtml = renderToStaticMarkup(h(LanguageSwitch, { lang: "en", onChange: no }));
    expect(enHtml).toContain('aria-label="Language"');
    expect(enHtml).toMatch(/lang="en"[^>]*aria-pressed="true"/);
    expect(enHtml).toMatch(/lang="hi"[^>]*aria-pressed="false"/);
    expect(enHtml).toContain("English");
    expect(enHtml).toContain("हिन्दी");

    const hiHtml = renderToStaticMarkup(h(LanguageSwitch, { lang: "hi", onChange: no }));
    expect(hiHtml).toContain('aria-label="भाषा"');
    expect(hiHtml).toMatch(/lang="en"[^>]*aria-pressed="false"/);
    expect(hiHtml).toMatch(/lang="hi"[^>]*aria-pressed="true"/);
  });
});

describe("ClientPage and Parts in Hindi", () => {
  const draft = { picks: { q1: "Home" }, texts: {}, comment: "" };

  it("translates all client page UI words while keeping owner words and client quotes verbatim", () => {
    const html = renderToStaticMarkup(
      h(ClientForm, {
        view: waitingView,
        draft,
        busy: false,
        problem: "",
        name: "",
        lang: "hi",
        onDraft: no,
        onName: no,
        onSend: no,
        onSign: no,
        onRefresh: no,
      }),
    );
    // Translated UI words
    for (const hiWord of [
      CLIENT_COPY.hi.intro,
      CLIENT_COPY.hi.understoodHeading,
      CLIENT_COPY.hi.questionsHeading,
      CLIENT_COPY.hi.ownWords,
      CLIENT_COPY.hi.commentOptional,
      CLIENT_COPY.hi.send,
      CLIENT_COPY.hi.signOffLater,
      CLIENT_COPY.hi.checkUpdates,
      CLIENT_COPY.hi.status.confirmed,
      CLIENT_COPY.hi.status.unclear,
      CLIENT_COPY.hi.status.missing,
      CLIENT_COPY.hi.notInMessage,
    ]) {
      expect(html).toContain(hiWord);
    }
    // Owner's own words and client's quotes are never translated
    for (const verbatim of ["Cafe website", "Menu page", "a menu page", "Payments", "maybe payments", "Hosting", "Which pages?", "Home", "Menu"]) {
      expect(html).toContain(verbatim);
    }
  });

  it("translates sign-off, stopped, and empty points states in Hindi", () => {
    const readyHtml = renderToStaticMarkup(
      h(ClientForm, {
        view: { ...waitingView, state: "ready", answered: ["q1"] },
        draft,
        busy: false,
        problem: "",
        name: "",
        lang: "hi",
        onDraft: no,
        onName: no,
        onSend: no,
        onSign: no,
        onRefresh: no,
      }),
    );
    expect(readyHtml).toContain(CLIENT_COPY.hi.signOffHeading);
    expect(readyHtml).toContain(CLIENT_COPY.hi.signOffMeaning);
    expect(readyHtml).toContain(CLIENT_COPY.hi.yourName);
    expect(readyHtml).toContain(CLIENT_COPY.hi.signOffButton);
    expect(readyHtml).toContain(CLIENT_COPY.hi.noQuestions);

    const signedHtml = renderToStaticMarkup(
      h(ClientForm, {
        view: { ...waitingView, state: "signed", signoff: { name: "Asha", at: Date.UTC(2027, 0, 13), version: 2, digest: "d" } },
        draft,
        busy: false,
        problem: "",
        name: "",
        lang: "hi",
        onDraft: no,
        onName: no,
        onSend: no,
        onSign: no,
        onRefresh: no,
      }),
    );
    expect(signedHtml).toContain("Asha");
    expect(signedHtml).toContain("सहमति दे दी है");

    const stoppedHtml = renderToStaticMarkup(
      h(ClientForm, {
        view: { ...waitingView, state: "stopped" },
        draft,
        busy: false,
        problem: "",
        name: "",
        lang: "hi",
        onDraft: no,
        onName: no,
        onSend: no,
        onSign: no,
        onRefresh: no,
      }),
    );
    expect(stoppedHtml).toContain(CLIENT_COPY.hi.stopped);

    const emptyPointsHtml = renderToStaticMarkup(h(Points, { points: [], lang: "hi" }));
    expect(emptyPointsHtml).toContain(CLIENT_COPY.hi.noPointsYet);
  });

  it("sets lang on the ClientPage main element and renders the language switcher", () => {
    const enHtml = renderToStaticMarkup(h(ClientPage, { hash: "#bad" }));
    expect(enHtml).toContain('<main class="loop loop-page" lang="en">');
    expect(enHtml).toContain("English");
    expect(enHtml).toContain("हिन्दी");
    expect(enHtml).toContain(CLIENT_COPY.en.incompleteLink);

    const hiHtml = renderToStaticMarkup(h(ClientPage, { hash: "#bad", initialLang: "hi" }));
    expect(hiHtml).toContain('<main class="loop loop-page" lang="hi">');
    expect(hiHtml).toContain(CLIENT_COPY.hi.incompleteLink);
  });
});
