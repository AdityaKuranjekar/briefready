import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SettingsDialog } from "./Settings";
import { DEFAULT_SETTINGS, DEFAULT_TAB_KEY } from "./store";

describe("SettingsDialog", () => {
  it("renders nothing when closed", () => {
    const html = renderToStaticMarkup(
      createElement(SettingsDialog, {
        open: false,
        settings: DEFAULT_SETTINGS,
        tabKey: DEFAULT_TAB_KEY,
        onSave: () => {},
        onClose: () => {},
      }),
    );
    expect(html).toBe("");
  });

  it("renders all required settings controls when open", () => {
    const html = renderToStaticMarkup(
      createElement(SettingsDialog, {
        open: true,
        settings: DEFAULT_SETTINGS,
        tabKey: DEFAULT_TAB_KEY,
        onSave: () => {},
        onClose: () => {},
      }),
    );
    expect(html).toContain('role="dialog"');
    expect(html).toContain('aria-modal="true"');
    expect(html).toContain("Gemini");
    expect(html).toContain("Adaption");
    expect(html).toContain("Test key");
    expect(html).toContain("General");
    expect(html).toContain("Web");
    expect(html).toContain("App");
    expect(html).toContain("Shop");
    expect(html).toContain("Brand");
    expect(html).toContain("Extra words to treat as unclear");
    expect(html).toContain("Email signature");
    expect(html).toContain("Country code");
    expect(html).toContain("Slack address");
    expect(html).toContain("Discord address");
    expect(html).toContain("Light");
    expect(html).toContain("Dark");
    expect(html).toContain("Delete everything on this device");
  });
});
