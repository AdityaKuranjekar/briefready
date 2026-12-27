import "./runtime.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { percentiles } from "./runtime.mjs";

const lengths = [200, 1000, 3000, 6000];
const sizes = (prefix, fill, suffix = "") => (size) =>
  prefix + fill.repeat(Math.ceil(size / fill.length)).slice(0, size - prefix.length - suffix.length) + suffix;
const ordinary = sizes("Email team@example.test. Need one-page site. WhatsApp orders. We will send photos.\n\n",
  "The shop will open near the station. We are gathering examples for our meeting. ");
const probes = {
  dense: sizes("", "Email team@example.test. Need one-page site. WhatsApp orders. We will send photos.\n\n"),
  letters: sizes("", "a", "!"),
  digits: sizes("", "9", "!"),
  whitespace: sizes("?", " ", "!"),
  dashes: sizes("", "-", "x"),
  punctuation: sizes("", "!", "x"),
  addresses: sizes("Address: ", "Lane, ", "123456!"),
  budget: sizes("Budget: ", ": ", "x"),
  amounts: sizes("Budget: USD ", "9,", "x"),
  phone: sizes("+91 (12)", " 99", "9x"),
  versions: sizes("Need delivery by 31 ", " ", "Februaryx"),
  pages: sizes("Need Home, ", "home, ", "x"),
  email: sizes("Email a@", "a.", "!"),
  upi: sizes("UPI: a@", "a", "!"),
  reference: sizes("Style like ", "a.", "!"),
  url: sizes("Style like https://example.test/", "a", "]"),
  form: sizes("Contact form with name, ", "send to a@b. ", "!"),
  courtesy: sizes("Thanks ", " ", "x"),
  rgb: sizes("!", "🙂", "x"),
  repeats: sizes("Need ", "ab ", "!"),
  separated: sizes("", "word. ", "!"),
  placeholders: (size) => Array.from({ length: Math.ceil(size / 12) }, (_, i) => `[EMAIL_${i + 1}] `).join("").slice(0, size),
};

function measure(work, samples) {
  return percentiles(Array.from({ length: samples }, () => {
    const start = performance.now();
    work();
    return performance.now() - start;
  }));
}

async function stages({ size, family }) {
  const [{ mask, unmask }, { extractWithRules }, { buildBrief }, { replyText }] = await Promise.all([
    import("../src/privacy/mask.ts"), import("../src/extract/rules.ts"),
    import("../src/engine/buildBrief.ts"), import("../src/reply.ts"),
  ]);
  const source = (family === "ordinary" ? ordinary : probes[family])(size);
  const result = [];
  const stage = (name, work) => {
    parentPort.postMessage({ stage: name });
    const samples = family === "ordinary" ? 20 : 10;
    const prepared = work();
    const row = { family, size, stage: name, samples, ...measure(work, samples) };
    result.push(row);
    parentPort.postMessage({ row });
    return prepared;
  };
  const masked = stage("mask", () => mask(source));
  stage("unmask", () => unmask(masked.text, masked.entries));
  const points = stage("rules", () => extractWithRules(source));
  const brief = stage("engine", () => buildBrief(source, points));
  stage("reply", () => replyText(brief));
  return result;
}

async function loadPatterns() {
  const [{ API }, { getChildren, isRegularExpressionLiteral }] = await Promise.all([
    import("typescript/sync"), import("typescript/ast"),
  ]);
  const files = ["privacy/mask", "extract/rules", "extract/run", "engine/buildBrief", "engine/quote",
    "engine/decisions", "engine/support", "reply"];
  const rows = [];
  const api = new API();
  try {
    for (const file of files) {
      const path = `src/${file}.ts`;
      const source = readFileSync(new URL("../" + path, import.meta.url), "utf8");
      const lease = api.createSourceFile(path, source);
      const label = (pos) => `${path}:${source.slice(0, pos).split("\n").length}`;
      function visit(node) {
        if (isRegularExpressionLiteral(node)) {
          const end = node.text.lastIndexOf("/");
          rows.push({ at: label(node.end - node.text.length), pattern: node.text.slice(1, end), flags: node.text.slice(end + 1) });
        }
        for (const child of getChildren(node)) visit(child);
      }
      visit(lease.sourceFile);
      lease.dispose();
      const definitions = new Map();
      const expand = (pattern) => pattern.replace(/\$\{(\w+)\}/g, (_, name) => {
        assert.ok(definitions.has(name), `Missing regex fragment ${name} in ${path}`);
        return definitions.get(name);
      });
      const dynamic = /const (\w+) = String\.raw`([^`]+)`|new RegExp\(String\.raw`([^`]+)`, "([a-z]*)"\)/g;
      for (const match of source.matchAll(dynamic)) {
        const [, name, fragment, pattern, flags] = match;
        if (name) definitions.set(name, expand(fragment));
        else rows.push({ at: label(match.index), pattern: expand(pattern), flags });
      }
      const constructors = [...source.matchAll(/new RegExp\(/g)];
      const handled = [...source.matchAll(dynamic)].filter((match) => !match[1]).length
        + constructors.filter(({ index }) => /^(?:patterns\.join|rule\.(?:answer\.pattern|mention))/.test(source.slice(index + 11))).length;
      assert.equal(handled, constructors.length, `Review dynamic regex coverage in ${path}`);
      // The two rule clones are equivalent to the inventoried patterns with a global scan.
      if (file === "privacy/mask") {
        rows.push({ at: label(source.indexOf("new RegExp(")), flags: "g", generated: true });
      }
    }
  } finally {
    api.close();
  }
  assert.ok(rows.length > 90, "Regex inventory unexpectedly small");
  return rows;
}

function regexCase({ pattern, flags, generated, at, from = lengths[0] }) {
  const result = [];
  const terms = generated ? [] : [...new Set(pattern.match(/[a-zA-Z]{3,}/g) ?? [])].slice(0, 16);
  const prefixed = terms.flatMap((term) => [
    [`${term}+spaces`, sizes(term, " ", "!")],
    [`${term}+words`, sizes(term + " ", "ab ", "!")],
  ]);
  for (const size of lengths.filter((length) => length >= from)) {
    const candidates = generated ? [["placeholders", probes.placeholders]] : [
      ...Object.entries(probes), ...prefixed, ["ordinary", ordinary],
    ];
    let worst;
    for (const [family, input] of candidates) {
      parentPort.postMessage({ stage: "regex", at, size, family });
      const source = input(size);
      const expression = generated
        ? new RegExp((source.match(/\[EMAIL_\d+\]/g) ?? []).map((token) => "\\" + token.slice(0, -1) + "\\]").join("|"), flags)
        : new RegExp(pattern, flags.includes("y") || flags.includes("g") ? flags : flags + "g");
      const scan = () => {
        expression.lastIndex = 0;
        if (flags.includes("y")) expression.exec(source);
        else for (const match of source.matchAll(expression)) void match;
      };
      scan();
      const timings = measure(scan, 8);
      if (!worst || timings.max > worst.max) worst = { at, size, family, ...timings };
    }
    result.push(worst);
    parentPort.postMessage({ row: worst });
  }
  return result;
}

function isolated(task) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL(import.meta.url), { workerData: task });
    let progress = task.input;
    const rows = [];
    let watch;
    const restart = () => {
      clearTimeout(watch);
      watch = setTimeout(() => {
        void worker.terminate();
        resolve({ result: rows, timeout: progress });
      }, 2000);
    };
    restart();
    worker.on("message", (message) => {
      if (message.result) {
        clearTimeout(watch);
        resolve(message);
      } else if (message.row) {
        rows.push(message.row);
      } else {
        progress = { ...task.input, ...message };
        restart();
      }
    });
    worker.on("error", (error) => {
      clearTimeout(watch);
      reject(error);
    });
  });
}

if (!isMainThread) {
  const { kind, input } = workerData;
  parentPort.postMessage({ result: kind === "stages" ? await stages(input) : regexCase(input) });
} else {
  console.log("Timings in ms, nearest-rank percentiles. A worker watchdog bounds each probe at 2 s.");
  const stageRows = [];
  const timeouts = [];
  for (const size of lengths) {
    for (const family of ["ordinary", "dense", "budget", "reference", "whitespace", "form", "separated"]) {
      const { result, timeout } = await isolated({ kind: "stages", input: { size, family } });
      if (timeout) timeouts.push(timeout);
      stageRows.push(...result);
    }
  }
  console.table(stageRows);
  const regexes = await loadPatterns();
  const regexRows = [];
  for (const input of regexes) {
    let from = lengths[0];
    while (from !== undefined) {
      const { result, timeout } = await isolated({ kind: "regex", input: { ...input, from } });
      regexRows.push(...result);
      if (!timeout) break;
      timeouts.push(timeout);
      from = lengths.find((length) => length > (timeout.size ?? from));
    }
  }
  console.log(`${regexes.length} regexes. Slowest observed candidate per pattern and length; these probes do not prove a worst-case bound.`);
  console.table(regexRows);
  console.log("Watchdog timeouts:", JSON.stringify(timeouts));
  if (timeouts.length) process.exitCode = 1;
}
