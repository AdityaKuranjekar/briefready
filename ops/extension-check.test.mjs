// Tests for ops/extension-check.mjs. Run with: node --test ops/extension-check.test.mjs
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { extensionProblems, manifestFiles, unusedPermissions } from "./extension-check.mjs";

function makeTempDir(t) {
  const dir = mkdtempSync(join(tmpdir(), "briefready-ext-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function writeValidExtension(dir, manifestOverrides = {}) {
  const manifest = {
    manifest_version: 3,
    name: "Test",
    version: "1.0.0",
    permissions: ["activeTab", "scripting", "storage"],
    background: { service_worker: "background.js" },
    side_panel: { default_path: "panel.html" },
    ...manifestOverrides,
  };
  writeFileSync(join(dir, "manifest.json"), JSON.stringify(manifest));
  writeFileSync(join(dir, "background.js"), "chrome.scripting.executeScript({}); chrome.storage.session.set({});");
  writeFileSync(join(dir, "panel.html"), '<link rel="stylesheet" href="panel.css"><script type="module" src="panel.js"></script>');
  writeFileSync(join(dir, "panel.css"), "body {}");
  writeFileSync(join(dir, "panel.js"), "chrome.storage.session.get('k');");
}

test("manifestFiles collects all referenced paths", () => {
  const files = manifestFiles({
    background: { service_worker: "bg.js" },
    side_panel: { default_path: "panel.html" },
    icons: { 48: "icon48.png" },
    content_scripts: [{ js: ["content.js"], css: ["content.css"] }],
  });
  assert.deepEqual(files.sort(), ["bg.js", "content.css", "content.js", "icon48.png", "panel.html"]);
});

test("unusedPermissions flags permissions not referenced in code", () => {
  const code = "chrome.scripting.executeScript({}); chrome.storage.session.get();";
  assert.deepEqual(unusedPermissions(["activeTab", "scripting", "storage"], code), []);
  assert.deepEqual(unusedPermissions(["storage", "cookies", "history"], code), ["cookies", "history"]);
});

test("valid built extension passes", (t) => {
  const dir = makeTempDir(t);
  writeValidExtension(dir);
  assert.deepEqual(extensionProblems(dir), []);
});

test("fails when a manifest file or HTML asset is missing", (t) => {
  const dir = makeTempDir(t);
  writeValidExtension(dir, { action: { default_popup: "popup.html" } });
  rmSync(join(dir, "panel.css"));
  const problems = extensionProblems(dir);
  assert.ok(problems.some((p) => p.includes("popup.html")));
  assert.ok(problems.some((p) => p.includes("panel.css")));
});

test("fails when manifest asks for unused permissions or host_permissions", (t) => {
  const dir = makeTempDir(t);
  writeValidExtension(dir, {
    permissions: ["activeTab", "scripting", "storage", "tabs"],
    host_permissions: ["<all_urls>"],
  });
  const problems = extensionProblems(dir);
  assert.ok(problems.some((p) => p.includes("unused manifest permission: tabs")));
  assert.ok(problems.some((p) => p.includes("host_permissions")));
});
