// Tests for ops/bundle-check.mjs. Run with: node --test ops/bundle-check.test.mjs
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { bundleProblems, checkBundleContent } from "./bundle-check.mjs";

function makeTempDir(t) {
  const dir = mkdtempSync(join(tmpdir(), "briefready-bundle-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test("clean bundle passes", (t) => {
  const dir = makeTempDir(t);
  mkdirSync(join(dir, "assets"), { recursive: true });
  writeFileSync(join(dir, "index.html"), '<!doctype html><script type="module" src="/assets/app.js"></script>');
  writeFileSync(join(dir, "assets/app.js"), 'export const site = "https://briefready.briefready.workers.dev";');
  assert.deepEqual(bundleProblems(dir), []);
});

test("detects leaked server key names", () => {
  assert.match(checkBundleContent("assets/a.js", 'const k = "GEMINI_API_KEY";')[0], /GEMINI_API_KEY/);
  assert.match(checkBundleContent("assets/a.js", "env.ADAPTION_API_KEY")[0], /ADAPTION_API_KEY/);
  assert.match(checkBundleContent("assets/a.js", "RESEND_API_KEY")[0], /RESEND_API_KEY/);
  assert.match(checkBundleContent("assets/a.js", "CLOUDFLARE_API_TOKEN")[0], /CLOUDFLARE_API_TOKEN/);
});

test("detects source map files and sourceMappingURL comments", (t) => {
  const dir = makeTempDir(t);
  writeFileSync(join(dir, "app.js"), "console.log(1);\n//# sourceMappingURL=app.js.map");
  writeFileSync(join(dir, "app.js.map"), "{}");
  const problems = bundleProblems(dir);
  assert.ok(problems.some((p) => p.includes("source map file")));
  assert.ok(problems.some((p) => p.includes("source map reference")));
});

test("detects localhost addresses", () => {
  assert.match(checkBundleContent("assets/a.js", 'fetch("http://localhost:8787/api")')[0], /localhost/);
  assert.match(checkBundleContent("assets/a.js", 'const u = "ws://127.0.0.1:5173";')[0], /127\.0\.0\.1/);
  assert.match(checkBundleContent("assets/a.js", 'const h = "localhost:3000";')[0], /localhost:3000/);
});

test("fails when dist directory is missing or empty", (t) => {
  const dir = makeTempDir(t);
  assert.equal(bundleProblems(dir).length, 1);
  assert.equal(bundleProblems(join(dir, "missing")).length, 1);
});
