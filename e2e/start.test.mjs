import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";

const code = readFileSync(new URL("../public/start.js", import.meta.url), "utf8");

function page({ hash = "", tries = 0, started = false } = {}) {
  class HTMLScriptElement { type = "module"; }
  class HTMLLinkElement { rel = "stylesheet"; }
  const on = {}, classes = new Set(), store = new Map([["briefready.reloads.v1", String(tries)]]);
  const out = { reloads: 0, note: "", classes, store };
  vm.runInNewContext(code, {
    HTMLScriptElement, HTMLLinkElement,
    location: { hash, reload: () => { out.reloads++; } },
    sessionStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) },
    setTimeout: (run) => run(),
    addEventListener: (name, run) => { on[name] = run; },
    document: {
      documentElement: { classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c) } },
      getElementById: (id) => id === "shell" ? (started ? null : {}) : { replaceChildren: (note) => { out.note = note.textContent; } },
      createElement: () => ({ setAttribute() {} }),
    },
  });
  return { ...out, get reloads() { return out.reloads; }, get note() { return out.note; }, fail: () => on.error({ target: new HTMLScriptElement() }), load: () => on.load() };
}

test("a missing main file reloads the page, at most three times", () => {
  const first = page(); first.fail(); assert.equal(first.reloads, 1);
  const last = page({ tries: 3, hash: "#c=a.b" }); last.fail();
  assert.equal(last.reloads, 0); assert.match(last.note, /did not load/); assert.equal(last.classes.size, 0);
});
test("never reloads once the app has started", () => {
  const p = page({ started: true }); p.fail(); assert.equal(p.reloads, 0);
});
test("a good load clears the count, and only links hide the home page", () => {
  const p = page({ started: true, tries: 2 }); p.load(); assert.equal(p.store.get("briefready.reloads.v1"), "0");
  assert.equal(page({ hash: "#c=a.b" }).classes.has("opening-link"), true);
  assert.equal(page().classes.size, 0);
});
