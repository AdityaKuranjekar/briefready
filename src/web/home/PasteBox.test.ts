import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PasteBox } from "./PasteBox";

const none = () => {};

describe("PasteBox files", () => {
  it("lets Add a file choose pictures as well as documents", () => {
    const html = renderToStaticMarkup(createElement(PasteBox, {
      message: "", error: null, file: "", fileBusy: false, fileError: "", notice: "", dropping: false,
      onRead: none, onChange: none, onExample: none, onFile: none, onRemoveFile: none, onChatDone: none, onSettings: none, onGuide: none,
    }));
    for (const kind of [".docx", ".pdf", ".png", ".jpg", ".jpeg", ".webp"]) expect(html).toContain(kind);
  });
});
