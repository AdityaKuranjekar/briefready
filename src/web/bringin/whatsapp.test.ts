import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ChatPicker } from "./ChatPicker";
import { parseWhatsApp, pickChatMessages } from "./whatsapp";

const ANDROID_CHAT = [
  "12/01/2026, 09:15 am - Messages and calls are end-to-end encrypted. No one outside of this chat can read them.",
  "12/01/2026, 09:16 am - Asha: Hi, we need a new website for our bakery.",
  "We want home, menu and order pages.",
  "12/01/2026, 09:17 am - Asha: <Media omitted>",
  "12/01/2026, 09:18 am - Ravi: Got it. When do you need it live?",
  "12/01/2026, 09:19 am - Asha changed the group description",
  "20/01/2026, 10:00 am - Asha: By 15 February, budget is 25,000.",
  "20/01/2026, 10:01 am - Asha: This message was deleted",
].join("\n");

const IPHONE_CHAT = [
  "\uFEFF\u200E[05/02/26, 14:10:02] \u200EAsha: \u200EMessages and calls are end-to-end encrypted.",
  "[05/02/26, 14:11:10] Asha: Need a logo for our cafe.",
  "Warm earthy tones, simple icon.",
  "[05/02/26, 14:12:00] Asha: \u200Eimage omitted",
  "[05/02/26, 14:13:05] Ravi: Sure, any deadline?",
  "[05/02/26, 14:14:20] Asha: \u200E<attached: 00001-PHOTO.jpg>",
  "[18/02/26, 16:00:00] Asha: Next Friday would be great.",
].join("\n");

describe("parseWhatsApp", () => {
  it("parses Android exports with multi-line messages and drops system lines and media omitted", () => {
    const chat = parseWhatsApp(ANDROID_CHAT);
    expect(chat).not.toBeNull();
    expect(chat!.speakers).toEqual(["Asha", "Ravi"]);
    expect(chat!.droppedMedia).toBe(1);
    expect(chat!.lines.map((line) => [line.speaker, line.text])).toEqual([
      ["Asha", "Hi, we need a new website for our bakery.\nWe want home, menu and order pages."],
      ["Ravi", "Got it. When do you need it live?"],
      ["Asha", "By 15 February, budget is 25,000."],
    ]);
  });

  it("parses iPhone exports with directional marks, seconds and omitted media", () => {
    const chat = parseWhatsApp(IPHONE_CHAT);
    expect(chat).not.toBeNull();
    expect(chat!.speakers).toEqual(["Asha", "Ravi"]);
    expect(chat!.droppedMedia).toBe(2);
    expect(chat!.lines.map((line) => [line.speaker, line.text])).toEqual([
      ["Asha", "Need a logo for our cafe.\nWarm earthy tones, simple icon."],
      ["Ravi", "Sure, any deadline?"],
      ["Asha", "Next Friday would be great."],
    ]);
  });

  it("handles US month-first dates when day exceeds 12 in second slot", () => {
    const us = [
      "1/18/26, 9:00 AM - Asha: First note",
      "1/25/26, 9:05 AM - Asha: Second note",
    ].join("\n");
    const chat = parseWhatsApp(us)!;
    expect(chat.lines[0]!.day).toBe(Date.UTC(2026, 0, 18));
    expect(chat.lines[1]!.day).toBe(Date.UTC(2026, 0, 25));
  });

  it("returns null for plain text that is not a WhatsApp export", () => {
    expect(parseWhatsApp("Hi, we need a website by next month.")).toBeNull();
  });
});

describe("pickChatMessages", () => {
  it("filters by selected speakers and last N days", () => {
    const chat = parseWhatsApp(ANDROID_CHAT)!;
    const onlyAsha = pickChatMessages(chat, { speakers: ["Asha"], days: null });
    expect(onlyAsha.used).toBe(2);
    expect(onlyAsha.text).toContain("new website for our bakery");
    expect(onlyAsha.text).not.toContain("When do you need it live");

    const recent = pickChatMessages(chat, { speakers: ["Asha", "Ravi"], days: 5 });
    expect(recent.used).toBe(1);
    expect(recent.text).toBe("Asha: By 15 February, budget is 25,000.");
  });

  it("keeps the newest messages when over the limit and marks trimmed", () => {
    const raw = [
      "01/01/2026, 10:00 am - Asha: " + "older ".repeat(15).trim(),
      "02/01/2026, 10:00 am - Asha: Middle message here.",
      "03/01/2026, 10:00 am - Asha: Newest message kept.",
    ].join("\n");
    const chat = parseWhatsApp(raw)!;
    const picked = pickChatMessages(chat, { limit: 60 });
    expect(picked.trimmed).toBe(true);
    expect(picked.text).toContain("Newest message kept.");
    expect(picked.text).not.toContain("older");
  });

  it("returns empty when no speakers are selected", () => {
    const chat = parseWhatsApp(ANDROID_CHAT)!;
    expect(pickChatMessages(chat, { speakers: [] })).toEqual({
      text: "",
      used: 0,
      total: 0,
      trimmed: false,
    });
  });
});

describe("ChatPicker", () => {
  it("renders speaker checkboxes, days control, preview, trimmed notice and Use these messages button", () => {
    const chat = parseWhatsApp(ANDROID_CHAT)!;
    const html = renderToStaticMarkup(
      createElement(ChatPicker, {
        chat,
        limit: 55,
        onUse: () => {},
        onCancel: () => {},
      }),
    );
    expect(html).toContain("Asha");
    expect(html).toContain("Ravi");
    expect(html).toContain("Recent days");
    expect(html).toContain("Use these messages");
    expect(html).toMatch(/newest/i);
  });
});

describe("captions under media lines", () => {
  it("keeps a caption written on the lines after a media line", () => {
    const chat = parseWhatsApp(
      ["12/01/2026, 09:15 am - Asha: <Media omitted>", "Use this colour for the logo.", "12/01/2026, 09:16 am - Ravi: image omitted", "12/01/2026, 09:17 am - Ravi: ok"].join("\n"),
    )!;
    expect(chat.droppedMedia).toBe(2);
    expect(chat.lines.map((line) => [line.speaker, line.text])).toEqual([
      ["Asha", "Use this colour for the logo."],
      ["Ravi", "ok"],
    ]);
  });
});
