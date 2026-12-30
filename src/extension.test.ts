import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const folder = new URL("../extension/", import.meta.url);
const read = (name: string) => readFileSync(new URL(name, folder), "utf8");
const manifest = () => JSON.parse(read("manifest.json"));
const scripts = () => readdirSync(folder).filter((name) => /\.(?:js|html)$/.test(name));

describe("extension", () => {
  it("asks for exactly these permissions and no site access", () => {
    expect(manifest().manifest_version).toBe(3);
    expect(manifest().permissions).toEqual(["activeTab", "scripting", "contextMenus", "sidePanel", "storage"]);
    for (const key of ["host_permissions", "optional_permissions", "optional_host_permissions", "content_scripts", "externally_connectable", "web_accessible_resources"]) {
      expect(manifest()[key]).toBeUndefined();
    }
  });
  it("forbids network calls in its own pages", () => {
    expect(manifest().content_security_policy.extension_pages).toContain("connect-src 'none'");
    expect(scripts().length).toBeGreaterThan(2);
    for (const name of scripts()) expect(read(name)).not.toMatch(/fetch\(|XMLHttpRequest|WebSocket|sendBeacon|innerHTML/);
  });
  it("keeps the selection in session storage only", () => {
    expect(read("background.js") + read("panel.js")).not.toMatch(/storage\.(?:local|sync)/);
  });
  it("puts the text after the hash", () => {
    expect(read("panel.js")).toContain("/#t=${encodeURIComponent(");
  });
  it("names files that exist", () => {
    const { background, side_panel } = manifest();
    for (const name of [background.service_worker, side_panel.default_path]) expect(existsSync(new URL(name, folder))).toBe(true);
  });
});
