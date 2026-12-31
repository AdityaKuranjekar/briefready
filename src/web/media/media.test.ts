import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { mask, type MaskEntry } from "../../privacy/mask";
import {
  addPresetBox, burnAndRedraw, clampBox, MAX_SCREEN_BYTES, MAX_SCREENS, moveScreen, nudgeBox, resizeBox,
  pastedImages, splitFiles, validateScreenFile, type HideBox,
} from "./boxes";
import { applyVisibility, canShowKind, HiddenList, LOCKED_KINDS } from "./HiddenList";
import { errorMessage, Screens } from "./Screens";

describe("screen validation and ordering", () => {
  it("accepts PNG, JPEG and WebP up to 4 MB and up to 4 files", () => {
    expect(validateScreenFile({ type: "image/png", size: 100, name: "a.png" }, 0)).toBeNull();
    expect(validateScreenFile({ type: "image/jpeg", size: MAX_SCREEN_BYTES, name: "b.jpg" }, 3)).toBeNull();
    expect(validateScreenFile({ type: "image/webp", size: 500, name: "c.webp" }, 1)).toBeNull();
  });

  it("rejects more than 4 files, unsupported formats and files over 4 MB", () => {
    expect(validateScreenFile({ type: "image/png", size: 100, name: "a.png" }, MAX_SCREENS)).toMatch(/4/);
    expect(validateScreenFile({ type: "image/gif", size: 100, name: "a.gif" }, 0)).toMatch(/PNG, JPEG, or WebP/);
    expect(validateScreenFile({ type: "image/png", size: MAX_SCREEN_BYTES + 1, name: "big.png" }, 0)).toMatch(/4 MB/);
    expect(validateScreenFile({ type: "image/png", size: 0, name: "empty.png" }, 0)).toBeTruthy();
  });

  it("reorders screenshots safely without mutating the input", () => {
    const list = ["first", "second", "third"];
    expect(moveScreen(list, 1, -1)).toEqual(["second", "first", "third"]);
    expect(moveScreen(list, 1, 1)).toEqual(["first", "third", "second"]);
    expect(moveScreen(list, 0, -1)).toEqual(list);
    expect(moveScreen(list, 2, 1)).toEqual(list);
    expect(list).toEqual(["first", "second", "third"]);
  });
});

describe("hide boxes and pixel burning", () => {
  it("clamps dragged boxes and ignores tiny accidental clicks", () => {
    expect(clampBox(0.5, 0.5, 0.2, 0.1, "b1")).toEqual({ id: "b1", x: 0.2, y: 0.1, w: 0.3, h: 0.4 });
    expect(clampBox(-0.2, -0.1, 1.5, 1.4, "b2")).toEqual({ id: "b2", x: 0, y: 0, w: 1, h: 1 });
    expect(clampBox(0.2, 0.2, 0.205, 0.205, "tiny")).toBeNull();
  });

  it("supports keyboard presets, nudging and resizing inside bounds", () => {
    const top = addPresetBox("top", "t1");
    expect(top).toEqual({ id: "t1", x: 0, y: 0, w: 1, h: 0.14 });
    const mid = addPresetBox("center", "c1");
    expect(nudgeBox(mid, 0.05, -0.05).x).toBeCloseTo(mid.x + 0.05);
    expect(nudgeBox(mid, -5, -5)).toMatchObject({ x: 0, y: 0 });
    expect(resizeBox(mid, 0.05, 0.05).w).toBeCloseTo(mid.w + 0.05);
    expect(resizeBox(mid, -5, -5).w).toBeGreaterThanOrEqual(0.04);
  });

  it("always redraws the image to canvas and burns solid black boxes into pixels", async () => {
    const calls: unknown[][] = [];
    const fillStyles: string[] = [];
    const ctx = {
      _fillStyle: "",
      get fillStyle() { return this._fillStyle; },
      set fillStyle(value: string) { this._fillStyle = value; fillStyles.push(value); },
      drawImage: vi.fn((...args: unknown[]) => calls.push(["drawImage", ...args])),
      fillRect: vi.fn((...args: unknown[]) => calls.push(["fillRect", ...args])),
    };
    const fakeCanvas = {
      width: 0,
      height: 0,
      getContext: () => ctx,
      toBlob: (cb: (blob: Blob | null) => void, type?: string) => {
        cb(new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], { type: type ?? "image/png" }));
      },
    };
    const boxes: HideBox[] = [{ id: "1", x: 0.1, y: 0.2, w: 0.5, h: 0.25 }];
    const out = await burnAndRedraw(
      { naturalWidth: 1000, naturalHeight: 500 } as HTMLImageElement,
      boxes,
      "screen-1.png",
      () => fakeCanvas as unknown as HTMLCanvasElement,
    );

    expect(fakeCanvas.width).toBe(1000);
    expect(fakeCanvas.height).toBe(500);
    expect(ctx.drawImage).toHaveBeenCalledTimes(1);
    expect(ctx.fillRect).toHaveBeenCalledWith(100, 100, 500, 125);
    expect(fillStyles).toContain("#000000");
    expect(out.type).toBe("image/png");
    expect(out.name).toBe("screen-1.png");

    // Even with zero boxes, redraws so location metadata is dropped.
    ctx.drawImage.mockClear();
    ctx.fillRect.mockClear();
    await burnAndRedraw(
      { naturalWidth: 800, naturalHeight: 600 } as HTMLImageElement,
      [],
      "screen-2.png",
      () => fakeCanvas as unknown as HTMLCanvasElement,
    );
    expect(ctx.drawImage).toHaveBeenCalledTimes(1);
    expect(ctx.fillRect).not.toHaveBeenCalled();
  });
});

describe("Screens component", () => {
  it("renders add control and an explicit Send these to AI to read button", () => {
    const html = renderToStaticMarkup(h(Screens, { onText: () => {} }));
    expect(html).toContain("Choose pictures");
    expect(html).toContain("Send these to AI to read");
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Send these to AI to read/);
  });
});

describe("HiddenList", () => {
  const locked: MaskEntry[] = [
    { kind: "CARD", placeholder: "[CARD_1]", value: "4111 1111 1111 1111" },
    { kind: "AADHAAR", placeholder: "[AADHAAR_1]", value: "2345 6789 0123" },
    { kind: "PAN", placeholder: "[PAN_1]", value: "ABCDE1234F" },
    { kind: "BANK", placeholder: "[BANK_1]", value: "HDFC0001234" },
    { kind: "SECRET", placeholder: "[SECRET_1]", value: "sk_live_abcdefghijklmnop" },
  ];
  const toggleable: MaskEntry[] = [
    { kind: "NAME", placeholder: "[NAME_1]", value: "Priya" },
    { kind: "EMAIL", placeholder: "[EMAIL_1]", value: "priya@example.test" },
    { kind: "PHONE", placeholder: "[PHONE_1]", value: "9876543210" },
  ];

  it("never allows Card, Aadhaar, PAN, bank or secret to be shown", () => {
    for (const kind of ["CARD", "AADHAAR", "PAN", "BANK", "SECRET"] as const) {
      expect(LOCKED_KINDS.has(kind)).toBe(true);
      expect(canShowKind(kind)).toBe(false);
    }
    expect(canShowKind("NAME")).toBe(true);
    expect(canShowKind("EMAIL")).toBe(true);
    expect(canShowKind("PHONE")).toBe(true);
  });

  it("unmasks only allowed entries that the user chose to show, and never locked kinds", () => {
    const all = [...toggleable, ...locked];
    const masked = "Hi [NAME_1], email [EMAIL_1], card [CARD_1], pan [PAN_1], secret [SECRET_1]";
    // Even if locked placeholders are forced into the shown set, they stay hidden.
    const shown = new Set(["[NAME_1]", "[CARD_1]", "[PAN_1]", "[SECRET_1]"]);
    const result = applyVisibility(masked, all, shown);
    expect(result).toContain("Priya");
    expect(result).toContain("[EMAIL_1]");
    expect(result).toContain("[CARD_1]");
    expect(result).toContain("[PAN_1]");
    expect(result).toContain("[SECRET_1]");
    expect(result).not.toContain("4111");
    expect(result).not.toContain("ABCDE1234F");
    expect(result).not.toContain("sk_live_");
  });

  it("lists what mask() found with Hidden default, Show to AI option for allowed kinds, and no Show to AI for locked kinds", () => {
    const found = mask("Hi I am Priya, email priya@example.test, PAN ABCDE1234F");
    const html = renderToStaticMarkup(h(HiddenList, { entries: found.entries, shown: new Set<string>(), onToggle: () => {} }));
    expect(html).toContain("Hidden");
    expect(html).toContain("Show to AI");
    expect(html).toContain("Priya");
    expect(html).toContain("Always hidden");

    const lockedOnly = renderToStaticMarkup(h(HiddenList, { entries: locked, shown: new Set<string>(), onToggle: () => {} }));
    expect(lockedOnly).toContain("Always hidden");
    expect(lockedOnly).not.toContain("Show to AI");
  });

  it("renders nothing when mask() found no private items", () => {
    expect(renderToStaticMarkup(h(HiddenList, { entries: [], shown: new Set<string>(), onToggle: () => {} }))).toBe("");
  });
});

describe("pictures from paste, drop and the file picker", () => {
  const png = new File(["x"], "image.png", { type: "image/png" });
  const doc = new File(["x"], "brief.docx");

  it("splits pictures from other files", () => {
    expect(splitFiles([doc, png, png])).toEqual({ images: [png, png], others: [doc] });
  });

  it("takes pasted pictures only when the paste has no text", () => {
    expect(pastedImages({ files: [png], getData: () => "" })).toEqual([png]);
    expect(pastedImages({ files: [png], getData: () => "cell from Excel" })).toEqual([]);
    expect(pastedImages({ files: [doc], getData: () => "" })).toEqual([]);
  });

  it("warns that Google's AI reads the pictures before anything is sent", () => {
    const html = renderToStaticMarkup(h(Screens, { onText: () => {} }));
    expect(html).toContain("Google’s AI reads the text in your pictures. Cover private details first.");
    expect(html).toContain("We store nothing.");
  });

  it("says when no text was found", () => {
    expect(errorMessage("no-text", 422)).toMatch(/no readable text/i);
  });
});
