import assert from "node:assert/strict";
import test from "node:test";
import { preview } from "vite";
import { auditContrast, auditLayout } from "./accessibility.mjs";
import { startChrome, until } from "./chrome.mjs";
import { by, withPage } from "./page.mjs";

const message = by("textbox", "Your client's message");
const skip = by("button", "See the draft brief");
const result = by("heading", /before you send a price\.$|^Nothing left to ask\. Now decide your price\.$/);
const clientMessage = by("region", "Client message");

const bakery = "Hi! We run a small bakery in Pune and need a modern website. Home, menu and contact page, plus online orders. We'll send the photos and the menu text. Need it before 15 February for the wedding season. Keep it simple. Can you share price and timeline?";
const submit = (page) => page.evaluate(() => document.querySelector("form.paste").requestSubmit());

async function toReply(page) {
  await until(async () => await page.exists(skip) || await page.exists(result), "the questions or the reply");
  if (await page.exists(skip)) await page.click(skip);
  await page.locate(result);
}

async function readBakery(page) {
  await page.fill(message, bakery);
  await submit(page);
  await toReply(page);
  await page.locate(by("heading", "Can I price this?"));
}

async function pressEscape(page) {
  const params = { key: "Escape", code: "Escape", windowsVirtualKeyCode: 27, modifiers: 0 };
  await page.send("Input.dispatchKeyEvent", { ...params, type: "rawKeyDown" });
  await page.send("Input.dispatchKeyEvent", { ...params, type: "keyUp" });
}

async function pressCtrlK(page) {
  const params = { key: "k", code: "KeyK", windowsVirtualKeyCode: 75, modifiers: 2 };
  await page.send("Input.dispatchKeyEvent", { ...params, type: "rawKeyDown" });
  await page.send("Input.dispatchKeyEvent", { ...params, type: "keyUp" });
}

async function expectText(page, locator, value) {
  await until(async () => (await page.text(locator)).includes(value), JSON.stringify(value));
}

async function auditScreen(page, width, label) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.allSettled(document.getAnimations().map((animation) => animation.finished));
    await new Promise(requestAnimationFrame);
    return true;
  });
  const layout = await page.evaluate(auditLayout);
  assert.equal(layout.width, width, `${label}: viewport width`);
  assert.ok(layout.scrollWidth <= layout.clientWidth, `${label}: sideways scroll ${JSON.stringify(layout)}`);
  assert.deepEqual(layout.smallTargets, [], `${label}: controls smaller than 44 x 44 CSS px`);
  const contrast = await page.evaluate(auditContrast);
  assert.ok(contrast.count > 0, `${label}: expected rendered text to check`);
  assert.deepEqual(contrast.failures, [], `${label}: text contrast below 4.5:1`);
  return contrast.lowest;
}

test("Light panel after the brief in Chrome", { timeout: 120_000 }, async (suite) => {
  const server = await preview({ envDir: false, preview: { host: "127.0.0.1", port: 0, strictPort: true } });
  suite.after(() => server.close());
  const origin = "http://127.0.0.1:" + server.httpServer.address().port;
  const chrome = await startChrome();
  suite.after(async () => {
    if (chrome.stderr().includes("FATAL")) suite.diagnostic(chrome.stderr());
    await chrome.close();
  });
  await chrome.send("Browser.grantPermissions", { origin, permissions: ["clipboardReadWrite", "clipboardSanitizedWrite"] });

  const reducedMotion = (page, value) => page.send("Emulation.setEmulatedMedia",
    { features: [{ name: "prefers-reduced-motion", value: value ? "reduce" : "no-preference" }] });

  async function scenario(name, run) {
    await suite.test(name, { timeout: 20_000 }, () => withPage(chrome, origin, async (page) => {
      await reducedMotion(page, true);
      await run(page);
      await page.assertCleanConsole();
    }));
  }

  await scenario("quote check shows verdict, settled count and reasons, and updates when an open point is settled", async (page) => {
    await readBakery(page);
    const quoteCheck = by("region", "Can I price this?");
    await expectText(page, quoteCheck, "Not yet");
    await expectText(page, quoteCheck, "decisions settled");
    const before = await page.evaluate(() => ({
      verdict: document.querySelector(".desk-ready-verdict")?.dataset.verdict,
      summary: document.querySelector(".desk-ready-count")?.textContent,
      reasons: document.querySelectorAll(".desk-ready-reasons li").length,
    }));
    assert.equal(before.verdict, "not-yet");
    assert.match(before.summary, /^\d+ of \d+ decisions settled$/);
    assert.ok(before.reasons > 0);

    // Settling the ordering question increases the settled count.
    await page.click(by("button", /^\d\. How should your customers order/));
    await page.click(by("button", "I know this", by("region", "Your reply")));
    const know = by("group", "How should customers order?");
    await page.click(by("button", "An order form", know));
    await page.click(by("button", "They told me", know));
    await until(async () => {
      const summary = await page.evaluate(() => document.querySelector(".desk-ready-count")?.textContent);
      return summary && summary !== before.summary;
    }, "quote check settled count to update");
  });

  await scenario("price sheet computes row amounts, open ranges and grand totals, and clears", async (page) => {
    await readBakery(page);
    await page.click(by("button", /^Work out your price/));
    const sheet = by("region", "Price sheet");
    await page.locate(sheet);

    await page.fill(by("spinbutton", "Hourly rate (₹)", sheet), "1500");
    await page.fill(by("spinbutton", "Hours for Home, menu and contact page", sheet), "4");
    await page.fill(by("spinbutton", "Low hours for Online orders", sheet), "6");
    await page.fill(by("spinbutton", "High hours for Online orders", sheet), "10");

    await until(() => page.evaluate(() => document.querySelector(".est-total-value")?.textContent === "₹15,000 to ₹21,000"),
      "price sheet total ₹15,000 to ₹21,000");
    assert.equal(await page.evaluate(() => document.querySelector('[aria-label="Amount for Home, menu and contact page"]')?.textContent), "₹6,000");
    assert.equal(await page.evaluate(() => document.querySelector('[aria-label="Amount for Online orders"]')?.textContent), "₹9,000 to ₹15,000");
    assert.equal(await page.evaluate(() => document.querySelector(".est-total-hours")?.textContent), "10 to 14 hr");

    await page.click(by("button", "Copy as text", sheet));
    await expectText(page, sheet, "Copied price sheet.");
    const copiedText = await page.evaluate(() => navigator.clipboard.readText());
    assert.match(copiedText, /₹15,000 to ₹21,000/);
    assert.match(copiedText, /10 to 14 hr/);

    await page.click(by("button", "Clear", sheet));
    await until(() => page.evaluate(() => document.querySelector(".est-total-value")?.textContent === "-"),
      "price sheet total to clear");
  });

  await scenario("agreement shows confirmed points, open points, rules, signatures and enables .ics reminder", async (page) => {
    await readBakery(page);
    await page.click(by("button", /^Write the agreement/));
    const agreement = by("article", "Scope agreement");
    await page.locate(agreement);
    await expectText(page, agreement, "Confirmed points");
    await expectText(page, agreement, "Home, menu and contact page");
    await expectText(page, agreement, "Points still open");
    await expectText(page, agreement, "Online orders");
    await expectText(page, agreement, "Not included unless we both add it");
    await expectText(page, agreement, "Changes to this scope");
    await page.locate(by("region", "Signatures"));

    const downloadBtn = by("button", "Download reminder (.ics)");
    assert.equal(await page.inspect(downloadBtn, function () { return this.disabled; }), true);
    await page.evaluate(() => {
      const input = document.querySelector('.agree-date-field input[type="date"]');
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
      setter.call(input, "2027-01-15");
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await until(() => page.inspect(downloadBtn, function () { return !this.disabled; }), "reminder button to enable");
  });

  await scenario("Send or save opens with formats and preview, and Esc closes it and restores focus", async (page) => {
    await readBakery(page);
    const trigger = by("button", "Send or save");
    await page.click(trigger);
    const dialog = by("dialog", "Send or save");
    await page.locate(dialog);
    await expectText(page, dialog, "Copy or download");
    await page.click(by("button", "Markdown", dialog));
    await until(() => page.evaluate(() => document.querySelector(".br-preview")?.textContent?.includes("#")), "markdown preview");
    await page.click(by("button", "Copy text", dialog));
    await expectText(page, dialog, "Copied to clipboard.");

    await pressEscape(page);
    await until(async () => !await page.exists(dialog), "Send or save dialog to close on Esc");
    assert.equal(await page.inspect(trigger, function () { return document.activeElement === this; }), true);
  });

  await scenario("settings keep an extra unclear word across reload and apply it to the brief", async (page) => {
    await readBakery(page);
    await page.click(by("button", "Settings"));
    const dialog = by("dialog", "Settings");
    await page.locate(dialog);
    const wordInput = by("textbox", "Extra words to treat as unclear", dialog);
    await page.click(by("tab", "Reading", dialog));
    await page.fill(wordInput, "menu");
    await page.click(by("button", "Save", dialog));
    await until(async () => !await page.exists(dialog), "Settings dialog to close");
    await expectText(page, by("list", "Unclear points"), "Home, menu and contact page");

    await page.reload();
    await page.locate(result);
    await expectText(page, by("list", "Unclear points"), "Home, menu and contact page");
    await page.click(by("button", "Settings"));
    await page.locate(dialog);
    await page.click(by("tab", "Reading", dialog));
    assert.equal(await page.value(by("textbox", "Extra words to treat as unclear", dialog)), "menu");
    await pressEscape(page);
    await until(async () => !await page.exists(dialog), "Settings dialog to close on Esc");
  });

  await scenario("saved briefs appear on the home page and open again", async (page) => {
    await readBakery(page);
    await page.click(by("button", "New message"));
    await page.locate(message);
    const recent = by("region", "Recent briefs");
    await page.locate(recent);
    const openSaved = by("button", /small bakery in Pune/, recent);
    await page.click(openSaved);
    await page.locate(result);
    await expectText(page, clientMessage, "small bakery in Pune");
  });

  await scenario("Ctrl+K opens the command menu, filters commands, runs Settings and closes with Esc", async (page) => {
    await readBakery(page);
    await pressCtrlK(page);
    const menu = by("dialog", "Quick menu");
    await page.locate(menu);
    const search = by("combobox", "Search actions", menu);
    await page.locate(search);
    await pressEscape(page);
    await until(async () => !await page.exists(menu), "Command menu to close on Esc");

    await pressCtrlK(page);
    await page.locate(menu);
    await page.type("set");
    await until(() => page.evaluate(() => {
      const items = [...document.querySelectorAll(".desk-menu-item")];
      return items.length === 1 && items[0].textContent.includes("Settings");
    }), "filtered Settings command");
    await page.key("Enter");
    await until(async () => !await page.exists(menu), "Command menu to close after running command");
    await page.locate(by("dialog", "Settings"));
    await pressEscape(page);
  });

  for (const width of [360, 1440]) {
    await scenario(`light panel has no sideways scroll, 44px targets and 4.5:1 contrast at ${width}px`, async (page) => {
      await page.viewport(width, 900);
      await readBakery(page);
      const base = await auditScreen(page, width, `${width}px panel`);

      await page.click(by("button", /^Work out your price/));
      await page.locate(by("region", "Price sheet"));
      await page.fill(by("spinbutton", "Hourly rate (₹)"), "1000");
      await page.fill(by("spinbutton", "Hours for Home, menu and contact page"), "2");
      const price = await auditScreen(page, width, `${width}px price sheet`);

      await page.click(by("button", /^Write the agreement/));
      await page.locate(by("article", "Scope agreement"));
      const agree = await auditScreen(page, width, `${width}px agreement`);

      await page.click(by("button", "Send or save"));
      await page.locate(by("dialog", "Send or save"));
      const takeout = await auditScreen(page, width, `${width}px Send or save`);
      await pressEscape(page);
      await until(async () => !await page.exists(by("dialog", "Send or save")), "Send or save to close");

      await page.click(by("button", "Settings"));
      await page.locate(by("dialog", "Settings"));
      const settings = await auditScreen(page, width, `${width}px Settings`);
      await pressEscape(page);
      await until(async () => !await page.exists(by("dialog", "Settings")), "Settings to close");

      await pressCtrlK(page);
      await page.locate(by("dialog", "Quick menu"));
      const menu = await auditScreen(page, width, `${width}px Command menu`);
      await pressEscape(page);
      await until(async () => !await page.exists(by("dialog", "Quick menu")), "Command menu to close");

      await page.click(by("button", "New message"));
      await page.locate(by("region", "Recent briefs"));
      const saved = await auditScreen(page, width, `${width}px Recent briefs`);

      suite.diagnostic(`${width}px minimum text contrast ${Math.min(base, price, agree, takeout, settings, menu, saved).toFixed(2)}:1`);
    });
  }

  await scenario("a payment trap becomes a question, terms reach the agreement, and a moved date shows as changed", async (page) => {
    await page.viewport(390, 844);
    await page.fill(message, "Need a 4 page website for my bakery by 15 January. Budget Rs 40000. We will pay after the site is live, and we want unlimited changes.");
    await submit(page);
    await toReply(page);
    await page.locate(by("heading", "Watch out before you quote"));
    await auditScreen(page, 390, "traps");
    const [, ask] = await page.evaluate(() => {
      const row = document.querySelector(".br-risk-item");
      row.querySelector("button").click();
      return row.querySelector(".br-risk-ask").textContent.split("Ask: ");
    });
    await until(() => page.evaluate((words) => document.querySelector(".result .letter").textContent.includes(words), ask), "the question in the reply");

    await page.evaluate(() => { for (const part of document.querySelectorAll(".guide-part > button[aria-expanded=false]")) part.click(); });
    await until(() => page.evaluate(() => { for (const part of document.querySelectorAll(".agree-wrap details")) part.open = true; return Boolean(document.querySelector(".agree-wrap details")); }), "the agreement");
    await until(() => page.evaluate(() => Boolean(document.querySelector(".br-terms-panel textarea"))), "the terms form");
    await page.fill(by("textbox", "Payment"), "Half before I start.");
    await page.evaluate(() => document.querySelector(".br-terms-panel form").requestSubmit());
    await until(() => page.evaluate(() => [...document.querySelectorAll(".agree-rule p")].some((part) => part.textContent === "Half before I start.")), "the terms in the agreement");
    await auditScreen(page, 390, "terms");

    // On a phone the bar with this button belongs to the brief, and the agreement below covers it.
    await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
    await page.click(by("button", "Copy reply"));
    await page.fill(by("textbox", "Paste what they replied"), "Make it 20 January");
    await page.click(by("button", "Read their answer"));
    await page.click(by("tab", "What changed"));
    await until(() => page.evaluate(() => document.body.textContent.includes("Make it 20 January") && document.body.textContent.includes("Finish by 20 January")), "the new date in both places");
    assert.equal(await page.evaluate(() => document.querySelector(".brief").textContent.includes("Finish by 15 January")), false);
    await auditScreen(page, 390, "what changed");
  });

  await scenario("settings hold connections and accuracy, and the tools page opens and fits a phone", async (page) => {
    await page.viewport(390, 844);
    await page.click(by("button", "Settings"));
    const dialog = by("dialog", "Settings");
    for (const [name, words] of [["Connections", "/mcp"], ["Accuracy", "13 of 55"]]) {
      await page.click(by("tab", name, dialog));
      await until(async () => (await page.text(dialog)).includes(words), name + " section");
      await auditScreen(page, 390, name);
    }
    await pressEscape(page);
    await page.viewport(1440, 900);
    await page.click(by("link", "Connect"));
    await page.viewport(390, 844);
    await page.locate(by("heading", "Use BriefReady where you already work"));
    await auditScreen(page, 390, "tools");
    await page.viewport(1440, 900);
    await auditScreen(page, 1440, "tools wide");
  });

  await scenario("the dark theme keeps 4.5:1 contrast on the home page, the brief and the dialogs", async (page) => {
    await page.viewport(1440, 900);
    const dark = () => page.evaluate(async () => {
      document.documentElement.dataset.theme = "dark";
      await new Promise((done) => setTimeout(done, 400));
    });
    await dark();
    const problems = [];
    const audit = async (name) => { try { await auditScreen(page, 1440, name); } catch (error) { problems.push(`${name}: ${error.message}`); } };
    await audit("dark home");
    await readBakery(page);
    await dark();
    await audit("dark brief");
    await page.click(by("button", "Send or save"));
    await page.locate(by("dialog", "Send or save"));
    await audit("dark Send or save");
    await pressEscape(page);
    await until(async () => !await page.exists(by("dialog", "Send or save")), "Send or save to close");
    await page.click(by("button", "Settings"));
    await page.locate(by("dialog", "Settings"));
    await dark();
    await audit("dark Settings");
    assert.deepEqual(problems, []);
  });
});
