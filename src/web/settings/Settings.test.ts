import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SettingsDialog, type SettingsDialogProps } from "./Settings";
import { DEFAULT_SETTINGS, DEFAULT_TAB_KEY } from "./store";

const render = (extra: Partial<SettingsDialogProps> = {}) => renderToStaticMarkup(
  createElement(SettingsDialog, {
    open: true,
    settings: DEFAULT_SETTINGS,
    tabKey: DEFAULT_TAB_KEY,
    onSave: () => {},
    onClose: () => {},
    ...extra,
  }),
);
const selected = (html: string) => /role="tab" id="[^"]*-tab-([a-z]+)"[^>]*aria-selected="true"/.exec(html)?.[1];

describe("SettingsDialog", () => {
  it("renders nothing when closed", () => {
    expect(render({ open: false })).toBe("");
  });

  it("renders all required settings controls when open", () => {
    const html = render();
    for (const text of ['role="dialog"', 'aria-modal="true"', 'role="tablist"', "Gemini", "Adaption", "Test key",
      "General", "Web", "App", "Shop", "Brand", "Extra words to treat as unclear", "Words to hide", "Email signature",
      "WhatsApp country code", "Slack address", "Discord address", "Light", "Dark", "Your standard terms",
      "Delete everything on this device"]) expect(html).toContain(text);
    expect(html.match(/role="tab"/g)).toHaveLength(7);
    expect(html.match(/role="tabpanel"/g)).toHaveLength(7);
    expect(selected(html)).toBe("general");
  });

  it("opens on the section asked for", () => {
    expect(selected(render({ section: "privacy" }))).toBe("privacy");
  });

  it("never puts one form inside another", () => {
    let depth = 0;
    for (const [tag] of render().matchAll(/<\/?form\b/g)) {
      depth += tag === "<form" ? 1 : -1;
      expect(depth).toBeLessThanOrEqual(1);
    }
  });

  it("shows the cards passed in before the country code", () => {
    const html = render({ connections: createElement("p", null, "Card from the lead") });
    expect(html.indexOf("Card from the lead")).toBeGreaterThan(-1);
    expect(html.indexOf("Card from the lead")).toBeLessThan(html.indexOf("WhatsApp country code"));
  });

  it("links to the accuracy page unless given something to show", () => {
    expect(render()).toContain('href="#trust"');
    const html = render({ accuracy: createElement("p", null, "Measured here") });
    expect(html).toContain("Measured here");
    expect(html).not.toContain('href="#trust"');
  });
});
