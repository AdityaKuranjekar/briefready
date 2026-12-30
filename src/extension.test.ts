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

describe("pinned brief", () => {
  it("adds a second right-click item that checks against the pinned brief", () => {
    const background = read("background.js");
    expect(background).toContain('id: "compare"');
    expect(background).toContain('title: "Check against the pinned brief"');
    expect(background).toContain('contexts: ["selection"]');
  });
  it("tells the panel which action was asked for", () => {
    expect(read("background.js")).toMatch(/mode/);
    expect(read("panel.js")).toContain("mode");
  });
  it("has Pin, Unpin and Copy reply controls", () => {
    const html = read("panel.html");
    for (const id of ["pin", "unpin", "copy-reply", "diff"]) expect(html).toContain(`id="${id}"`);
    expect(html).toContain("Pin this brief");
    expect(html).toContain("Unpin");
  });
  it("keeps the pinned points in session storage only", () => {
    expect(read("panel.js")).toContain("storage.session.set({ pinned");
    expect(read("panel.js")).not.toMatch(/storage\.(?:local|sync)/);
  });
  it("compares with compareMessage on masked text", () => {
    const check = read("check.js");
    expect(check).toContain('from "../src/loop/compare"');
    expect(check).toMatch(/compareMessage\(agreed, mask\(visibleText\(/);
  });
  it("pins only the confirmed points, as SharedPoint values", async () => {
    // @ts-expect-error the extension bundle entry has no type declarations
    const engine = await import("../extension/check.js");
    const pinned = engine.pinnedFrom({
      confirmed: [{ title: "Website pages", quotes: ["3 pages: home, about, contact"] }],
      unclear: [{ title: "Blog", quotes: ["maybe a blog"] }],
      missing: [{ title: "Budget", quotes: [] }],
    });
    expect(pinned).toEqual([{ id: "p1", title: "Website pages", status: "confirmed", quote: "3 pages: home, about, contact" }]);
  });
  it("finds a change against the pinned points and writes a reply to copy", async () => {
    // @ts-expect-error the extension bundle entry has no type declarations
    const engine = await import("../extension/check.js");
    const pinned = [{ id: "p1", title: "Website pages", status: "confirmed", quote: "3 pages: home, about, contact" }];
    const result = engine.compare(pinned, "Change of plan: make it 6 pages, home, about, contact and shop.");
    expect(result.changed.length + result.added.length + result.unclear.length).toBeGreaterThan(0);
    expect(engine.changeNote(result)).toContain("Please reply to agree");
  });
});
