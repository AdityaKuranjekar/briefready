import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DICTATE_LANGS, DICTATE_NOTICE, Dictate, appendDictated, speechSupported } from "./Dictate";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Dictate", () => {
  it("reports unsupported when SpeechRecognition is missing and renders nothing", () => {
    vi.stubGlobal("window", {});
    expect(speechSupported()).toBe(false);
    const html = renderToStaticMarkup(createElement(Dictate, { onText: () => {} }));
    expect(html).toBe("");
  });

  it("renders microphone button when webkitSpeechRecognition is present", () => {
    vi.stubGlobal("window", { webkitSpeechRecognition: function FakeSpeech() {} });
    expect(speechSupported()).toBe(true);
    const html = renderToStaticMarkup(createElement(Dictate, { onText: () => {} }));
    expect(html).toContain("Dictate");
    expect(html).toContain("English");
    expect(html).toContain("Hindi");
  });

  it("includes English and Hindi language options and the exact first-use notice", () => {
    expect(DICTATE_LANGS.map((lang) => lang.label)).toEqual(["English", "Hindi"]);
    expect(DICTATE_NOTICE).toBe("Your browser may send your voice to its maker to turn it into text.");
  });

  it("shows the first-use notice when rendered in confirm mode", () => {
    vi.stubGlobal("window", { SpeechRecognition: function FakeSpeech() {} });
    const html = renderToStaticMarkup(createElement(Dictate, { onText: () => {}, initialAsk: true }));
    expect(html).toContain("Your browser may send your voice to its maker to turn it into text.");
  });

  it("appends dictated text cleanly to existing box text", () => {
    expect(appendDictated("", "We need a logo")).toBe("We need a logo");
    expect(appendDictated("Hi there.", "We need a logo")).toBe("Hi there. We need a logo");
    expect(appendDictated("Hi there.\n", "  We need a logo  ")).toBe("Hi there.\nWe need a logo");
    expect(appendDictated("Hi there.", "   ")).toBe("Hi there.");
  });
});
