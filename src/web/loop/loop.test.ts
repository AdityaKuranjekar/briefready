import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildBrief } from "../../engine/buildBrief";
import type { Brief, Item } from "../../engine/types";
import { LIMITS, type ClientView, type OwnerView, type Snapshot } from "../../loop/types";
import { createLoopApi, LoopError, parseLoopLink, problemText } from "./api";
import { ChangeResult } from "./ChangeCheck";
import { buildReply, ClientForm, wouldDropTyping } from "./ClientPage";
import { createPoller, FAST_MS, QUIET_MS, SLOW_MS } from "./live";
import { nextLine, OwnerDashboard, SharePreview, shareLinks, withLink } from "./LoopPanel";
import { toSnapshot } from "./snapshot";

const snapshot: Snapshot = {
  version: 2, title: "Cafe website",
  points: [
    { id: "a", title: "Menu page", status: "confirmed", quote: "a menu page" },
    { id: "b", title: "Payments", status: "unclear", quote: "maybe payments" },
    { id: "c", title: "Hosting", status: "missing" },
  ],
  questions: [{ id: "q1", decisionId: "q1", ask: "Which pages?", options: ["Home", "Menu"] }],
};
const clientView: ClientView = { state: "waiting", snapshot, answered: [], agreed: [], expiresAt: Date.UTC(2027, 0, 13) };
const ownerView: OwnerView = {
  id: "p1", agreed: [], state: "needs-approval", snapshot, round: 1, canEmail: false, comments: [{ at: 1, text: "Soon please" }],
  rules: { freedom: 1, dailyEmails: 3, remindAfterDays: 3, maxRounds: 4 },
  pending: { id: "d1", purpose: "questions", subject: "A few questions", body: "Hello" },
  proposals: [{ id: "x", questionId: "q1", decisionId: "q1", text: "not sure yet", kind: "open" }],
  events: [{ at: 1, by: "owner", what: "Published" }], expiresAt: Date.UTC(2027, 0, 13), toReview: 1, emailsLeft: 2,
};
const no = () => {};

function fake(status: number, body: unknown) {
  const calls: { url: string; init: RequestInit }[] = [];
  const api = createLoopApi((async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return new Response(JSON.stringify(body), { status });
  }) as typeof fetch);
  return { api, calls };
}

describe("api", () => {
  it("calls every route with keys in headers, never in the address", async () => {
    const { api, calls } = fake(200, {});
    await api.create(snapshot);
    await api.owner("p1", "OK");
    await api.act("p1", "OK", { type: "stop" });
    await api.remove("p1", "OK");
    await api.client("p1", "CK");
    await api.reply("p1", "CK", { version: 2, answers: [] });
    await api.signoff("p1", "CK", { version: 2, name: "A" });
    expect(calls.map((c) => c.init.method + " " + c.url)).toEqual([
      "POST /api/projects", "GET /api/projects/p1", "POST /api/projects/p1/actions", "DELETE /api/projects/p1",
      "GET /api/client/p1", "POST /api/client/p1/reply", "POST /api/client/p1/signoff",
    ]);
    const headers = calls.map((c) => c.init.headers as Record<string, string>);
    expect(headers[1]!["X-Owner-Key"]).toBe("OK");
    expect(headers[4]!["X-Client-Key"]).toBe("CK");
    expect(calls.some((c) => /OK|CK/.test(c.url))).toBe(false);
  });
  it.each([[400, "invalid"], [403, "wrong-key"], [404, "not-found"], [409, "out-of-date"], [410, "gone"], [413, "too-large"], [429, "too-many"]])(
    "gives a plain message for %i", async (status, code) => {
      const error = await fake(status, { error: code }).api.client("p", "k").catch((e: unknown) => e);
      expect(error).toBeInstanceOf(LoopError);
      expect((error as LoopError).status).toBe(status);
      expect((error as LoopError).message).toBe(problemText(status));
      expect((error as LoopError).message).not.toContain(code + " ");
    });
  it("says when the network is down", async () => {
    const api = createLoopApi((async () => { throw new TypeError("x"); }) as typeof fetch);
    await expect(api.client("p", "k")).rejects.toMatchObject({ status: 0, message: problemText(0) });
  });
  it("reads both link kinds and refuses broken ones", () => {
    expect(parseLoopLink("#c=ab.cd-_1", "c")).toEqual({ id: "ab", key: "cd-_1" });
    expect(parseLoopLink("#p=ab.cd", "p")).toEqual({ id: "ab", key: "cd" });
    for (const bad of ["#c=ab", "#c=.cd", "#c=a/b.cd", "#p=ab.cd", ""]) expect(parseLoopLink(bad, "c")).toBeNull();
  });
});

describe("toSnapshot", () => {
  const item = (over: Partial<Item>): Item => ({
    id: "i", type: "pages", title: "Menu page", label: "confirmed", place: "clear", origin: "client",
    evidence: [{ start: 0, end: 11, quote: "a menu page" }], vagueWords: [], openDecisions: [], reason: "r", ...over,
  });
  const source = "Hi, I want a menu page. Call me on 9876543210. My budget is secret-unused.";
  const brief: Brief = {
    source, summary: "A menu page, call 9876543210",
    items: [item({ condition: "only-my-condition", title: "Page for 9876543210" })],
    questions: [], laterQuestions: [], rejected: [], suggestions: { x: "my-own-suggestion" },
    unused: [{ start: 0, end: 3, quote: "secret-unused" }],
  };
  it("never shares the message, unused words, conditions, notes or masked values", () => {
    const text = JSON.stringify(toSnapshot(brief));
    for (const secret of [source, "9876543210", "secret-unused", "only-my-condition", "my-own-suggestion"]) expect(text).not.toContain(secret);
    expect(text).toContain("a menu page");
    expect(text).toContain("[PHONE_1]");
  });
  it("drops a quote that is the whole message", () => {
    const whole = { ...brief, source: "a menu page" };
    expect(toSnapshot(whole).points[0]!.quote).toBeUndefined();
  });
  it("shares the questions of a real brief and stays inside the limits", () => {
    const real = buildBrief("We need a website with online payment.", []);
    const out = toSnapshot({ ...real, items: Array.from({ length: 90 }, (_, i) => item({ id: "i" + i, title: "t".repeat(400) })) });
    expect(out.points).toHaveLength(LIMITS.points);
    expect(out.points[0]!.title.length).toBeLessThanOrEqual(LIMITS.title);
    expect(out.questions.map((q) => q.decisionId)).toEqual(real.questions.map((q) => q.id));
  });
});

describe("client page", () => {
  const draft = { picks: { q1: "Home" }, texts: {}, comment: "  " };
  it("sends typed words over a tapped option, and only open questions", () => {
    expect(buildReply(clientView, draft)).toEqual({ version: 2, answers: [{ questionId: "q1", text: "Home" }] });
    expect(buildReply(clientView, { ...draft, texts: { q1: " All three " } })!.answers[0]!.text).toBe("All three");
    expect(buildReply({ ...clientView, answered: ["q1"] }, draft)).toBeNull();
    expect(buildReply(clientView, { picks: { q1: "Gone option" }, texts: {}, comment: "" })).toBeNull();
    expect(buildReply(clientView, { picks: {}, texts: {}, comment: "Hello" })).toEqual({ version: 2, answers: [], comment: "Hello" });
  });
  const page = (view: ClientView) => renderToStaticMarkup(h(ClientForm, {
    view, draft, busy: false, problem: "", name: "", onDraft: no, onName: no, onSend: no, onSign: no, onRefresh: no,
  }));
  it("shows each status in words, the questions and what is kept", () => {
    const html = page(clientView);
    for (const text of ["Confirmed", "Unclear", "Missing", "a menu page", "Which pages?", "Or in your own words", "14 days", "No account"]) expect(html).toContain(text);
  });
  it("offers sign off only when ready, and shows who signed", () => {
    expect(page(clientView)).not.toContain("Your name");
    expect(page({ ...clientView, state: "ready", answered: ["q1"] })).toContain("Your name");
    const signed = page({ ...clientView, state: "signed", signoff: { name: "Asha", at: 0, version: 2, digest: "d" } });
    expect(signed).toContain("Signed off by Asha");
    expect(signed).not.toContain("<textarea");
  });
  it("closes a stopped project", () => {
    expect(page({ ...clientView, state: "stopped" })).not.toContain("<textarea");
  });
});

describe("owner panel", () => {
  it("previews what is shared and needs a tick", () => {
    const html = renderToStaticMarkup(h(SharePreview, { snapshot, agreed: false, busy: false, label: "Send to client", onAgree: no, onSend: no }));
    for (const text of ["Cafe website", "maybe payments", "Which pages?", "14 days"]) expect(html).toContain(text);
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Send to client/);
  });
  it("shows the pending email, open answers and activity, and never accepts an open answer", () => {
    const html = renderToStaticMarkup(h(OwnerDashboard, { view: ownerView, clientLink: "https://x.test/#c=p1.k", busy: false, onAction: no, onDelete: no }));
    for (const text of ["I sent it", "Reject", "Keep open", "not sure yet", "Published", "Soon please", "Copy link", "wa.me", "mail.google.com", "mailto:", "Stop and delete"]) expect(html).toContain(text);
    expect(html).not.toContain("Approve and send");
    expect(html).not.toContain(">Accept<");
  });
  it("offers sending only with a mail service and an address", () => {
    const html = renderToStaticMarkup(h(OwnerDashboard, { view: { ...ownerView, canEmail: true, clientEmail: "a@b.test" }, busy: false, onAction: no, onDelete: no }));
    expect(html).toContain("Approve and send");
  });
  it("puts the client link in a hand-sent message once", () => {
    expect(withLink("Hello", "L#c=1.2")).toBe("Hello\n\nL#c=1.2");
    expect(withLink("Hello L#c=1.2", "L#c=1.2")).toBe("Hello L#c=1.2");
    expect(shareLinks("S u", "B&", "a@b.test").mail).toBe("mailto:a%40b.test?subject=S%20u&body=B%26");
  });
});

describe("change check", () => {
  it("lists changes in words and says when there are none", () => {
    const html = renderToStaticMarkup(h(ChangeResult, { changes: { added: ["Blog"], changed: [{ before: "2 pages", after: "5 pages" }], removed: ["Logo"] } }));
    for (const text of ["Added", "Blog", "Changed", "2 pages", "5 pages", "Removed", "Logo"]) expect(html).toContain(text);
    expect(renderToStaticMarkup(h(ChangeResult, { changes: { added: [], changed: [], removed: [] } }))).toContain("No changes found");
  });
});

describe("the owner line", () => {
  const replied = [{ at: 1, by: "client" as const, what: "Client replied" }, { at: 1, by: "system" as const, what: "Next email prepared" }];
  it("says what happened, what was written and what it waits for", () => {
    expect(nextLine({ ...ownerView, events: replied })).toBe(
      "The client replied. The questions email is written. It waits for your approval. 1 answer also waits for your review.");
    expect(nextLine({ ...ownerView, events: replied, pending: undefined, state: "answered", toReview: 2 })).toBe(
      "The client replied. No email is waiting. Waiting for you to review 2 answers.");
    expect(nextLine({ ...ownerView, events: [], pending: undefined, state: "waiting", toReview: 0 })).toBe("No email is waiting. Waiting for the client.");
    expect(nextLine({ ...ownerView, state: "signed" })).toContain("signed off");
  });
  it("shows the line and the emails left only where we can send", () => {
    const html = (canEmail: boolean) => renderToStaticMarkup(h(OwnerDashboard, { view: { ...ownerView, canEmail }, busy: false, onAction: no, onDelete: no }));
    expect(html(true)).toContain("2 emails left today.");
    expect(html(true)).toContain("It waits for your approval.");
    expect(html(false)).not.toContain("left today");
  });
});

describe("live answers", () => {
  afterEach(() => { vi.useRealTimers(); });
  function poll(result: () => Promise<boolean>) {
    vi.useFakeTimers();
    let seen = true;
    const check = vi.fn(result);
    const poller = createPoller(check, () => seen);
    const show = (value: boolean) => { seen = value; poller.visibility(); };
    const after = async (ms: number) => { const before = check.mock.calls.length; await vi.advanceTimersByTimeAsync(ms); return check.mock.calls.length - before; };
    return { poller, show, after };
  }
  it("checks every 10 seconds, then every 60 after 5 quiet minutes", async () => {
    const t = poll(async () => false);
    expect(await t.after(FAST_MS)).toBe(1);
    await t.after(QUIET_MS - FAST_MS);
    expect(await t.after(SLOW_MS - 1)).toBe(0);
    expect(await t.after(1)).toBe(1);
    t.poller.touch();
    expect(await t.after(FAST_MS)).toBe(1);
  });
  it("stays fast while things change", async () => {
    const t = poll(async () => true);
    await t.after(QUIET_MS * 2);
    expect(await t.after(FAST_MS)).toBe(1);
  });
  it("backs off after an error", async () => {
    const t = poll(async () => { throw new Error("down"); });
    expect(await t.after(FAST_MS)).toBe(1);
    expect(await t.after(SLOW_MS - 1)).toBe(0);
    expect(await t.after(1)).toBe(1);
  });
  it("stops when hidden, checks at once on return, and stops for good", async () => {
    const t = poll(async () => false);
    t.show(false);
    expect(await t.after(QUIET_MS)).toBe(0);
    t.show(true);
    expect(await t.after(0)).toBe(0);
    expect(await t.after(FAST_MS)).toBe(1);
    t.poller.stop();
    expect(await t.after(QUIET_MS)).toBe(0);
  });
  it("never takes away what the client is typing", () => {
    const empty = { picks: {}, texts: {}, comment: "" };
    const typing = { ...empty, texts: { q1: "Half a sen" } };
    const newer = { ...clientView, snapshot: { ...snapshot, version: 3 } };
    expect(wouldDropTyping(clientView, newer, empty, "")).toBe(false);
    expect(wouldDropTyping(clientView, newer, typing, "")).toBe(true);
    expect(wouldDropTyping(clientView, { ...clientView, answered: ["q1"] }, typing, "")).toBe(true);
    expect(wouldDropTyping(clientView, { ...clientView, state: "answered" }, typing, "")).toBe(false);
    expect(wouldDropTyping(clientView, { ...clientView, state: "stopped" }, { ...empty, comment: "Wait" }, "")).toBe(true);
    expect(wouldDropTyping({ ...clientView, state: "ready" }, { ...clientView, state: "needs-approval" }, empty, "Ash")).toBe(true);
  });
});
