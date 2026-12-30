import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

interface ManifestIcon {
  src: string;
  sizes: string;
  type: string;
  purpose?: string;
}

interface WebManifest {
  name: string;
  short_name: string;
  start_url: string;
  display: string;
  background_color: string;
  theme_color: string;
  icons: ManifestIcon[];
}

describe("public/manifest.webmanifest", () => {
  it("is valid JSON with SVG icons and no service worker", () => {
    const raw = readFileSync(new URL("../../../public/manifest.webmanifest", import.meta.url), "utf8");
    const manifest = JSON.parse(raw) as WebManifest;
    expect(manifest.name).toBe("BriefReady");
    expect(manifest.short_name).toBe("BriefReady");
    expect(manifest.display).toBe("standalone");
    expect(manifest.start_url).toBe("/");
    expect(Array.isArray(manifest.icons)).toBe(true);
    expect(manifest.icons.length).toBeGreaterThanOrEqual(2);
    for (const icon of manifest.icons) {
      expect(icon.type).toBe("image/svg+xml");
      expect(icon.sizes).toBe("any");
    }
    expect(manifest.icons.some((i) => i.purpose === "maskable")).toBe(true);
    expect(raw.toLowerCase()).not.toContain("serviceworker");
  });
});
