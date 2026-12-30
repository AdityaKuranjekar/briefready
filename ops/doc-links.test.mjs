// Tests for ops/doc-links.mjs. Run with: node --test ops/doc-links.test.mjs
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { docLinkProblems, extractDocRefs } from "./doc-links.mjs";

function makeTempDir(t) {
  const dir = mkdtempSync(join(tmpdir(), "briefready-docs-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test("extractDocRefs skips external links, anchors and fenced code blocks", () => {
  const md = [
    "[Live](https://example.test) [Section](#top) [Doc](docs/RUNBOOK.md#deploy)",
    "See `src/engine/buildBrief.ts`, `wrangler.jsonc`, `/api/health`, `GEMINI_API_KEY`, `dist/`.",
    "```sh",
    "[ignored](missing.md) `src/does-not-exist.ts`",
    "```",
  ].join("\n");
  const refs = extractDocRefs(md);
  assert.deepEqual(refs.links, ["docs/RUNBOOK.md"]);
  assert.deepEqual(refs.paths, ["src/engine/buildBrief.ts", "wrangler.jsonc"]);
});

test("valid links and file paths pass", (t) => {
  const dir = makeTempDir(t);
  mkdirSync(join(dir, "docs"), { recursive: true });
  mkdirSync(join(dir, "src"), { recursive: true });
  writeFileSync(join(dir, "src/index.ts"), "");
  writeFileSync(join(dir, "LICENSE"), "MIT");
  writeFileSync(join(dir, "README.md"), "[Arch](docs/ARCH.md) [MIT](LICENSE) `src/index.ts`");
  writeFileSync(join(dir, "docs/ARCH.md"), "See [index](../src/index.ts) and `src/index.ts`.");
  assert.deepEqual(docLinkProblems(dir), []);
});

test("missing link target and missing inline file path fail", (t) => {
  const dir = makeTempDir(t);
  mkdirSync(join(dir, "docs"), { recursive: true });
  writeFileSync(join(dir, "README.md"), "[Missing](docs/NOPE.md) and `src/ghost.ts`");
  writeFileSync(join(dir, "docs/GUIDE.md"), "[Broken](../ops/missing.mjs)");
  const problems = docLinkProblems(dir);
  assert.ok(problems.some((p) => p.includes("docs/NOPE.md")));
  assert.ok(problems.some((p) => p.includes("src/ghost.ts")));
  assert.ok(problems.some((p) => p.includes("../ops/missing.mjs")));
});
