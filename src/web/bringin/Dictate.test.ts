import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DICTATE_LANGS, DICTATE_NOTICE, Dictate, appendDictated, dictateError, speechSupported, wire } from "./Dictate";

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

describe("listening handlers", () => {
  const setup = () => {
    const recognition = { onresult: null, onerror: null, onend: null } as unknown as Parameters<typeof wire>[0];
    const active: { current: unknown } = { current: recognition };
    const ui = { text: vi.fn(), interim: vi.fn(), error: vi.fn(), ended: vi.fn() };
    wire(recognition, active as Parameters<typeof wire>[1], ui);
    return { recognition, active, ui };
  };

  it("ignores a replaced listener ending or failing", () => {
    const { recognition, active, ui } = setup();
    active.current = {};
    recognition.onerror?.({ error: "network" });
    recognition.onend?.();
    expect(ui.ended).not.toHaveBeenCalled();
    expect(ui.error).not.toHaveBeenCalled();
  });

  it("still adds final words that arrive after stop", () => {
    const { recognition, active, ui } = setup();
    active.current = null;
    recognition.onresult?.({ resultIndex: 0, results: [{ isFinal: true, 0: { transcript: "a logo" } }] });
    expect(ui.text).toHaveBeenCalledWith("a logo");
    expect(ui.interim).not.toHaveBeenCalled();
  });

  it("ends the current listener", () => {
    const { recognition, active, ui } = setup();
    recognition.onend?.();
    expect(ui.ended).toHaveBeenCalled();
    expect(active.current).toBeNull();
  });

  it("names each problem plainly", () => {
    expect(dictateError("audio-capture")).toMatch(/no microphone/i);
    expect(dictateError("network")).toMatch(/connection/i);
    expect(dictateError("service-not-allowed")).toMatch(/not allow/i);
    expect(dictateError("language-not-supported")).toMatch(/language/i);
    expect(dictateError("aborted")).toBe("");
  });
});
