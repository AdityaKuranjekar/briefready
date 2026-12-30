// Rules for the CI checks and the smoke check. Run with: node --test ops/platform.test.mjs
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { test } from "node:test";
import { licenceProblems } from "./licences.mjs";
import { smoke } from "./smoke.mjs";
import { initialFiles, overBudget } from "./weight.mjs";

const lock = (entry) => ({
  packages: {
    "": {},
    "node_modules/a": {
      license: "MIT",
      resolved: "https://registry.npmjs.org/a/-/a-1.tgz",
      integrity: "sha512-x",
      ...entry,
    },
  },
});

test("a permissive package from the registry passes", () => assert.deepEqual(licenceProblems(lock({})), []));
test("a copyleft licence fails in what we ship", () => assert.match(licenceProblems(lock({ license: "GPL-3.0" }))[0], /GPL-3.0/));
test("a build tool may be MPL, shipped code may not", () => {
  assert.deepEqual(licenceProblems(lock({ license: "MPL-2.0", dev: true })), []);
  assert.equal(licenceProblems(lock({ license: "MPL-2.0" })).length, 1);
});
test("a missing licence fails", () => assert.equal(licenceProblems(lock({ license: undefined })).length, 1));
test("another source or no checksum fails", () => {
  assert.equal(licenceProblems(lock({ resolved: "git+ssh://example.test/a" })).length, 1);
  assert.equal(licenceProblems(lock({ integrity: undefined })).length, 1);
});

const HTML = `<link rel="preload" as="font" href="/assets/f.woff2"><link rel="icon" href="/favicon.svg">
<meta property="og:image" content="https://other.test/p.jpg">
<script type="module" src="/assets/i.js"></script><link rel="stylesheet" href="/assets/i.css">`;

test("the first load is the page, its script, style and preloaded font", () =>
  assert.deepEqual(initialFiles(HTML), ["/assets/f.woff2", "/assets/i.js", "/assets/i.css"]));
test("only a size over its limit is reported", () => assert.deepEqual(overBudget({ first: 2, total: 1 }, { first: 1, total: 1 }), ["first: 2 bytes, limit 1"]));

const HEADERS = {
  "content-security-policy": "default-src 'none'; frame-ancestors 'none'",
  "x-content-type-options": "nosniff",
  "x-frame-options": "DENY",
  "referrer-policy": "no-referrer",
  "permissions-policy": "camera=()",
  "cross-origin-embedder-policy": "require-corp",
  "cross-origin-resource-policy": "same-origin",
  "cross-origin-opener-policy": "same-origin",
  "strict-transport-security": "max-age=31536000",
};
function site({ headers = HEADERS, health = { ok: true, ai: false }, missing = 404, script = "1" } = {}) {
  const seen = [];
  const fetch = async (url, init = {}) => {
    seen.push(init.method ?? "GET");
    const path = new URL(url).pathname;
    const reply = (body, status = 200) => new Response(body, { status, headers: { "cache-control": "no-store", ...headers } });
    if (path === "/") return reply(HTML);
    if (path === "/api/health") return reply(JSON.stringify(health));
    if (path === "/api/extract") return reply("{}", 405);
    if (path === "/assets/i.js") return reply(script);
    if (path.startsWith("/assets/")) return reply("1");
    return reply("{}", missing);
  };
  return { fetch, seen };
}
const failures = async (options) => (await smoke("https://site.test", site(options).fetch)).filter((c) => !c.ok).map((c) => c.name);

test("a good site passes and is only read", async () => {
  const fake = site();
  assert.deepEqual(
    (await smoke("https://site.test", fake.fetch)).filter((c) => !c.ok),
    [],
  );
  assert.deepEqual([...new Set(fake.seen)], ["GET"]);
});
test("a lost header is named", async () => {
  const { "x-frame-options": _, ...rest } = HEADERS;
  assert.ok((await failures({ headers: rest })).some((name) => name.includes("x-frame-options")));
});
test("bad health, a soft 404 and a heavy page fail", async () => {
  assert.ok((await failures({ health: {} })).some((name) => name.includes("health")));
  assert.ok((await failures({ missing: 200 })).some((name) => name.includes("404")));
  assert.ok((await failures({ script: randomBytes(500_000) })).some((name) => name.includes("weight")));
});
