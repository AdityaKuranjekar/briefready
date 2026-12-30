import { describe, expect, it, vi } from "vitest";
import { LIMITS, type ClientView, type OwnerView } from "../loop/types";
import { createMemoryCounter } from "./counter";
import { handleProjects, ProjectRoom, type ProjectsEnv } from "./projects";

const base = "https://briefready.test";
const DAY = 86_400_000;
const snapshot = {
  title: "Shop site",
  points: [{ id: "p1", title: "Pages", status: "unclear", quote: "some pages" }],
  questions: [
    { id: "q1", decisionId: "pages.list", ask: "Which pages do you need?", options: [] },
    { id: "q2", decisionId: "payments.how", ask: "Pay online or on delivery?", options: ["Online", "On delivery"] },
  ],
};

function setup({ mail = true, deliver = true } = {}) {
  let time = Date.UTC(2026, 11, 30, 12);
  const sent: { to: string; subject: string; text: string }[] = [];
  const logs: string[] = [];
  const memory = createMemoryCounter();
  const keys: string[] = [];
  const counter: typeof memory = { read: memory.read, take: (key, ...rest) => { keys.push(key); return memory.take(key, ...rest); } };
  const mailer = { ready: mail, send: vi.fn(async (message: (typeof sent)[number]) => { if (deliver) sent.push(message); return deliver; }) };
  const rooms = new Map<unknown, { room: ProjectRoom; values: Map<string, unknown>; alarm: number | null }>();
  function open(id: unknown) {
    let entry = rooms.get(id);
    if (!entry) {
      const values = new Map<string, unknown>();
      const made = { values, alarm: null as number | null } as { room: ProjectRoom; values: Map<string, unknown>; alarm: number | null };
      made.room = new ProjectRoom({
        storage: {
          get: async <T>(key: string) => structuredClone(values.get(key)) as T | undefined,
          put: async (key: string, value: unknown) => { values.set(key, structuredClone(value)); },
          deleteAll: async () => { values.clear(); },
          setAlarm: async (at: number) => { made.alarm = at; },
          deleteAlarm: async () => { made.alarm = null; },
        },
      }, {}, { mailer, counter, now: () => time, logger: (line) => logs.push(line) });
      rooms.set(id, made);
      entry = made;
    }
    return entry;
  }
  const env: ProjectsEnv = {
    PROJECTS: { idFromName: (name) => name, get: (id) => ({ fetch: (url, init) => open(id).room.fetch(new Request(url, init)) }) },
  };
  const deps = { counter, visitorKey: (r: Request) => r.headers.get("test-visitor") ?? "v", now: () => time, logger: (line: string) => logs.push(line) };
  async function call<T = unknown>(method: string, path: string, key?: string, body?: unknown, headers: Record<string, string> = {}) {
    const response = await handleProjects(new Request(base + path, {
      method,
      headers: {
        Origin: base, "Content-Type": "application/json",
        ...(key ? { [path.startsWith("/api/client") ? "X-Client-Key" : "X-Owner-Key"]: key } : {}), ...headers,
      },
      ...(body === undefined ? {} : { body: typeof body === "string" ? body : JSON.stringify(body) }),
    }), env, deps);
    return { status: response.status, body: await response.json() as T };
  }
  async function create() {
    const { status, body } = await call<{ id: string; ownerKey: string; clientKey: string; view: OwnerView }>("POST", "/api/projects", undefined, { snapshot });
    expect(status).toBe(200);
    const act = (action: object) => call<OwnerView & { error?: string }>("POST", `/api/projects/${body.id}/actions`, body.ownerKey, action);
    const reply = (value: object, key = body.clientKey) => call<ClientView & { error?: string }>("POST", `/api/client/${body.id}/reply`, key, value);
    const owner = async () => (await call<OwnerView>("GET", `/api/projects/${body.id}`, body.ownerKey)).body;
    const send = async (purpose: string, sentBy = "service") => {
      const draft = await act({ type: "draft-email", purpose });
      return act({ type: "approve-email", draftId: draft.body.pending!.id, sentBy });
    };
    return { ...body, act, reply, owner, send };
  }
  async function wake(id: string, days: number) {
    time += days * DAY;
    await rooms.get(id)!.room.alarm();
  }
  return { call, create, wake, sent, logs, rooms, mailer, keys, later: (ms: number) => { time += ms; } };
}

const rules = { freedom: 2, dailyEmails: 3, remindAfterDays: 3, maxRounds: 4 };
const linkKey = (text: string) => /#c=[\w-]+\.([\w-]+)/.exec(text)![1]!;

describe("the loop", () => {
  it("signs the accepted answers, and refuses to sign when nothing is agreed", async () => {
    const t = setup();
    const p = await t.create();
    await p.send("questions");
    await p.reply({ version: 1, answers: [{ questionId: "q1", text: "Home and contact" }, { questionId: "q2", text: "Online" }] });
    const [first, second] = (await p.owner()).proposals;
    await p.act({ type: "decide", proposalId: first!.id, decision: "kept-open" });
    const sign = () => t.call<ClientView>("POST", `/api/client/${p.id}/signoff`, p.clientKey, { version: 1, name: "Asha" });
    expect((await p.act({ type: "draft-email", purpose: "signoff" })).status).toBe(400);
    expect((await sign()).status).toBe(400);
    const view = (await p.act({ type: "decide", proposalId: second!.id, decision: "accepted" })).body;
    expect(view.pending?.purpose).toBe("signoff");
    await p.act({ type: "approve-email", draftId: view.pending!.id, sentBy: "owner" });
    const signed = (await sign()).body;
    expect(signed.receipt).toMatchObject({ points: [], agreed: [{ ask: "Pay online or on delivery?", answer: "Online" }] });
  });

  it("goes from publish to signed", async () => {
    const t = setup();
    const p = await t.create();
    expect(p.view).toMatchObject({ state: "draft", canEmail: true, round: 0 });
    await p.act({ type: "set-client-email", email: "client@example.com" });
    const drafted = await p.act({ type: "draft-email", purpose: "questions" });
    expect(drafted.body.state).toBe("needs-approval");
    expect(drafted.body.pending!.body).toContain(`${base}/#c=${p.id}.${p.clientKey}`);
    expect(t.sent).toHaveLength(0);
    const sent = await p.act({ type: "approve-email", draftId: drafted.body.pending!.id, sentBy: "service" });
    expect(sent.body).toMatchObject({ state: "waiting", round: 1 });
    expect(t.sent[0]).toMatchObject({ to: "client@example.com" });
    expect(t.sent[0]!.text).toContain("Which pages do you need?");

    const replied = await p.reply({ version: 1, answers: [{ questionId: "q1", text: "Home and contact" }, { questionId: "q2", text: "dekh lenge" }], comment: "Thanks" });
    expect(replied.body).toMatchObject({ state: "answered", answered: ["q1", "q2"] });
    let view = await p.owner();
    expect(view.proposals.map((x) => x.kind)).toEqual(["answer", "open"]);
    const open = view.proposals[1]!;
    expect((await p.act({ type: "decide", proposalId: open.id, decision: "accepted" })).status).toBe(400);
    await p.act({ type: "decide", proposalId: view.proposals[0]!.id, decision: "accepted" });
    view = (await p.act({ type: "decide", proposalId: open.id, decision: "kept-open" })).body;
    expect(view).toMatchObject({ state: "needs-approval", pending: { purpose: "signoff" } });

    view = (await p.act({ type: "publish", snapshot: { ...snapshot, title: "Shop site, agreed", questions: [] } })).body;
    expect(view).toMatchObject({ state: "draft", snapshot: { version: 2 } });
    expect((await p.send("signoff")).body.state).toBe("ready");

    const signoff = (value: object) => t.call<ClientView>("POST", `/api/client/${p.id}/signoff`, p.clientKey, value);
    expect((await signoff({ version: 1, name: "Asha" })).status).toBe(409);
    const signed = await signoff({ version: 2, name: "Asha" });
    expect(signed.body).toMatchObject({ state: "signed", signoff: { name: "Asha", version: 2 } });
    expect(signed.body.signoff!.digest).toMatch(/^[0-9a-f]{64}$/);
    expect((await signoff({ version: 2, name: "Asha" })).body.signoff).toEqual(signed.body.signoff);
    expect((await signoff({ version: 2, name: "Other" })).status).toBe(409);
    for (const line of t.logs) expect(line).not.toMatch(/client@example|Shop site|Asha|Home and contact/);
  });

  it("stores no key in plain form", async () => {
    const t = setup();
    const p = await t.create();
    await p.act({ type: "set-client-email", email: "client@example.com" });
    await p.send("questions");
    const stored = JSON.stringify([...t.rooms.get(p.id)!.values]);
    for (const key of [p.ownerKey, p.clientKey]) expect(stored).not.toContain(key);
  });

  it("refuses a wrong or missing key", async () => {
    const t = setup();
    const p = await t.create();
    const other = await t.create();
    expect((await t.call("GET", `/api/projects/${p.id}`, p.clientKey)).status).toBe(403);
    expect((await t.call("GET", `/api/projects/${p.id}`, other.ownerKey)).status).toBe(403);
    expect((await t.call("GET", `/api/projects/${p.id}`)).status).toBe(403);
    expect((await t.call("GET", `/api/client/${p.id}`, p.ownerKey)).status).toBe(403);
    expect((await t.call("DELETE", `/api/projects/${p.id}`, p.clientKey)).status).toBe(403);
    expect((await t.call("GET", `/api/projects/${"a".repeat(22)}`, p.ownerKey)).status).toBe(404);
  });

  it("refuses an old version and ignores a repeated reply", async () => {
    const t = setup();
    const p = await t.create();
    const value = { version: 1, answers: [{ questionId: "q1", text: "Home" }], comment: "Hi" };
    await p.reply(value);
    await p.reply(value);
    let view = await p.owner();
    expect(view.proposals).toHaveLength(1);
    expect(view.comments).toHaveLength(1);
    await p.act({ type: "decide", proposalId: view.proposals[0]!.id, decision: "accepted" });
    await p.reply(value);
    expect((await p.owner()).pending?.purpose).toBe("questions");
    await p.act({ type: "publish", snapshot: { ...snapshot, title: "New" } });
    expect((await p.reply(value)).status).toBe(409);
  });

  it("erases on delete and after 14 days", async () => {
    const t = setup();
    const p = await t.create();
    expect((await t.call("DELETE", `/api/projects/${p.id}`, p.ownerKey)).body).toEqual({ ok: true });
    expect(t.rooms.get(p.id)!.values.size).toBe(0);
    expect((await t.call("GET", `/api/client/${p.id}`, p.clientKey)).status).toBe(404);

    const q = await t.create();
    expect(t.rooms.get(q.id)!.alarm).toBe(q.view.expiresAt);
    await t.wake(q.id, LIMITS.days);
    expect(t.rooms.get(q.id)!.values.size).toBe(0);

    const r = await t.create();
    t.later(LIMITS.days * DAY);
    expect((await t.call("GET", `/api/client/${r.id}`, r.clientKey)).status).toBe(410);
    expect(t.rooms.get(r.id)!.values.size).toBe(0);
  });
});

describe("mail rules", () => {
  async function ready(t: ReturnType<typeof setup>, over: object = {}) {
    const p = await t.create();
    await p.act({ type: "set-client-email", email: "client@example.com" });
    await p.act({ type: "set-rules", rules: { ...rules, ...over } });
    return p;
  }

  it("sends reminders alone only at freedom 2, with a link that works", async () => {
    for (const [freedom, count] of [[0, 0], [1, 0], [2, 1]] as const) {
      const t = setup();
      const p = await ready(t, { freedom });
      await p.send("questions", "owner");
      await t.wake(p.id, 2);
      expect(t.sent).toHaveLength(0);
      await t.wake(p.id, 1);
      expect(t.sent).toHaveLength(count);
      if (!count) continue;
      expect((await t.call("GET", `/api/client/${p.id}`, linkKey(t.sent[0]!.text))).status).toBe(200);
      await p.reply({ version: 1, answers: [{ questionId: "q1", text: "Home" }] });
      await t.wake(p.id, 3);
      expect(t.sent).toHaveLength(1);
    }
  });

  it("does not send through the service at freedom 0 or with no service", async () => {
    const t = setup();
    expect((await (await ready(t, { freedom: 0 })).send("questions")).status).toBe(400);
    const off = setup({ mail: false });
    const p = await ready(off);
    expect((await p.send("questions")).status).toBe(400);
    expect((await p.owner()).canEmail).toBe(false);
    expect(t.sent.concat(off.sent)).toHaveLength(0);
  });

  it("keeps the draft when sending fails", async () => {
    const t = setup({ deliver: false });
    const p = await ready(t);
    expect((await p.send("questions")).status).toBe(503);
    expect(await p.owner()).toMatchObject({ state: "needs-approval", round: 0 });
  });

  it("caps emails per project and for everyone", async () => {
    const t = setup();
    const p = await ready(t, { dailyEmails: 1 });
    expect((await p.send("questions")).status).toBe(200);
    expect((await p.send("reminder")).status).toBe(429);
    expect((await p.act({ type: "set-client-email", email: "second@example.com" })).status).toBe(409);
    let last = 200;
    for (let i = 0; i < LIMITS.emailsPerDayAll; i++) {
      t.later(61_000);
      const next = await t.call<{ id: string; ownerKey: string }>("POST", "/api/projects", undefined, { snapshot }, { "test-visitor": `u${i}` });
      const act = (a: object) => t.call<OwnerView>("POST", `/api/projects/${next.body.id}/actions`, next.body.ownerKey, a, { "test-visitor": `u${i}` });
      await act({ type: "set-client-email", email: `client${i}@example.com` });
      const draft = await act({ type: "draft-email", purpose: "questions" });
      last = (await act({ type: "approve-email", draftId: draft.body.pending!.id, sentBy: "service" })).status;
    }
    expect(last).toBe(429);
    expect(t.sent).toHaveLength(LIMITS.emailsPerDayAll);
  });

  it("stops after the last round", async () => {
    const t = setup();
    const p = await ready(t, { maxRounds: 1 });
    await p.send("questions");
    expect((await p.act({ type: "draft-email", purpose: "questions" })).status).toBe(409);
  });
});

describe("input", () => {
  it("refuses unknown, wrong and oversized fields", async () => {
    const t = setup();
    const p = await t.create();
    const bad = async (value: unknown) => (await t.call("POST", "/api/projects", undefined, value)).status;
    expect(await bad({ snapshot, extra: 1 })).toBe(400);
    expect(await bad({ snapshot: { ...snapshot, secret: "x" } })).toBe(400);
    expect(await bad({ snapshot: { ...snapshot, title: "a".repeat(LIMITS.title + 1) } })).toBe(400);
    expect(await bad({ snapshot: { ...snapshot, points: [{ ...snapshot.points[0], note: "private" }] } })).toBe(400);
    expect(await bad("not json")).toBe(400);
    expect(await bad("a".repeat(200_000))).toBe(413);
    expect((await p.act({ type: "set-rules", rules: { ...rules, freedom: 3 } })).status).toBe(400);
    expect((await p.act({ type: "nope" })).status).toBe(400);
    expect((await p.reply({ version: 1, answers: [{ questionId: "zz", text: "x" }] })).status).toBe(400);
    expect((await p.reply({ version: 1, answers: [{ questionId: "q1", text: "x".repeat(LIMITS.text + 1) }] })).status).toBe(400);
  });

  it("keeps the origin rule and limits each visitor", async () => {
    const t = setup();
    expect((await t.call("POST", "/api/projects", undefined, { snapshot }, { Origin: "https://evil.test" })).status).toBe(403);
    expect((await t.call("GET", "/api/client/x", "k", undefined, { "Sec-Fetch-Site": "cross-site" })).status).toBe(403);
    for (let i = 0; i < LIMITS.projectsPerVisitorDay; i++) await t.create();
    expect((await t.call("POST", "/api/projects", undefined, { snapshot })).status).toBe(429);
  });
});

describe("the next email", () => {
  const both = { version: 1, answers: [{ questionId: "q1", text: "Home" }, { questionId: "q2", text: "Online" }] };
  const one = { version: 1, answers: [{ questionId: "q1", text: "Home" }] };
  async function asked(t: ReturnType<typeof setup>, over: object = {}) {
    const p = await t.create();
    await p.act({ type: "set-client-email", email: "client@example.com" });
    await p.act({ type: "set-rules", rules: { ...rules, ...over } });
    await p.send("questions");
    return p;
  }
  const decideAll = async (p: Awaited<ReturnType<typeof asked>>) => {
    for (const { id, decided } of (await p.owner()).proposals) if (!decided) await p.act({ type: "decide", proposalId: id, decision: "accepted" });
    return p.owner();
  };

  it("asks what is still open, and sends nothing at any freedom level", async () => {
    for (const freedom of [0, 1, 2]) {
      const t = setup();
      const p = await asked(t, { freedom: 1 });
      await p.act({ type: "set-rules", rules: { ...rules, freedom } });
      await p.reply(one);
      const view = await p.owner();
      expect(view).toMatchObject({ state: "needs-approval", round: 1, toReview: 1, pending: { purpose: "questions" } });
      expect(view.pending!.body).toContain("Pay online or on delivery?");
      expect(view.pending!.body).not.toContain("Which pages");
      expect(view.proposals[0]!.decided).toBeUndefined();
      await t.wake(p.id, 3);
      expect(t.sent).toHaveLength(1);
    }
  });

  it("waits for the review before sign-off, and never signs", async () => {
    const t = setup();
    const p = await asked(t);
    await p.reply(both);
    expect(await p.owner()).toMatchObject({ state: "answered", toReview: 2 });
    expect((await p.owner()).pending).toBeUndefined();
    const view = await decideAll(p);
    expect(view).toMatchObject({ state: "needs-approval", toReview: 0, pending: { purpose: "signoff" } });
    expect(view.signoff).toBeUndefined();
    expect(t.sent).toHaveLength(1);
  });

  it("goes to sign-off when no rounds are left", async () => {
    const t = setup();
    const p = await asked(t, { maxRounds: 1 });
    await p.reply(one);
    expect((await p.owner()).pending).toBeUndefined();
    expect((await decideAll(p)).pending?.purpose).toBe("signoff");
  });

  it("replaces a waiting draft when a reply arrives, and refuses the old one", async () => {
    const t = setup();
    const p = await asked(t);
    await p.reply(one);
    const first = (await p.owner()).pending!;
    await p.reply({ version: 1, answers: [{ questionId: "q2", text: "Online" }] });
    expect((await p.owner()).pending).toBeUndefined();
    expect((await p.act({ type: "approve-email", draftId: first.id, sentBy: "service" })).status).toBe(409);
    expect(t.sent).toHaveLength(1);
    expect((await decideAll(p)).pending?.purpose).toBe("signoff");
  });

  it("keeps a waiting draft while answers are reviewed, and does not write it again after a reject", async () => {
    const t = setup();
    const p = await asked(t);
    await p.reply(one);
    const draft = (await p.owner()).pending!;
    expect((await decideAll(p)).pending?.id).toBe(draft.id);
    const after = (await p.act({ type: "reject-email", draftId: draft.id })).body;
    expect(after.state).toBe("ready");
    expect(after.pending).toBeUndefined();
    // Changing a decision that was already made writes nothing either.
    await p.act({ type: "decide", proposalId: after.proposals[0]!.id, decision: "kept-open" });
    expect((await p.owner()).pending).toBeUndefined();
  });

  it("writes nothing after a comment alone", async () => {
    const t = setup();
    const p = await asked(t);
    await p.reply({ version: 1, answers: [], comment: "Please stop" });
    expect((await p.owner()).pending).toBeUndefined();
  });

  it("gives two tabs one draft, sent once", async () => {
    const t = setup();
    const p = await asked(t);
    await Promise.all([p.reply(one), p.reply(one)]);
    const [a, b] = await Promise.all([p.owner(), p.owner()]);
    expect(a.pending!.id).toBe(b.pending!.id);
    const approve = { type: "approve-email", draftId: a.pending!.id, sentBy: "service" };
    const both2 = await Promise.all([p.act(approve), p.act(approve)]);
    expect(both2.map(({ status }) => status).sort()).toEqual([200, 409]);
    expect(t.sent).toHaveLength(2);
  });
});

describe("mail limits", () => {
  async function project(t: ReturnType<typeof setup>, email: string, visitor = "v") {
    t.later(61_000);
    const from = { "test-visitor": visitor };
    const made = await t.call<{ id: string; ownerKey: string }>("POST", "/api/projects", undefined, { snapshot }, from);
    const path = `/api/projects/${made.body.id}`;
    const act = (action: object, who = from) => t.call<OwnerView>("POST", `${path}/actions`, made.body.ownerKey, action, who);
    const owner = async (who = from) => (await t.call<OwnerView>("GET", path, made.body.ownerKey, undefined, who)).body;
    await act({ type: "set-client-email", email });
    const send = async () => {
      const draft = await act({ type: "draft-email", purpose: "questions" });
      return (await act({ type: "approve-email", draftId: draft.body.pending!.id, sentBy: "service" })).status;
    };
    return { id: made.body.id, send, owner, act };
  }

  it("caps one client address at 5 a day, across visitors and letter case", async () => {
    const t = setup();
    for (let i = 0; i < LIMITS.emailsPerAddressDay; i++) {
      expect(await (await project(t, i % 2 ? "Client@Example.com" : "client@example.com", `u${i}`)).send()).toBe(200);
    }
    const next = await project(t, "client@example.com", "fresh");
    expect((await next.owner()).emailsLeft).toBe(0);
    expect(await next.send()).toBe(429);
    expect(t.sent).toHaveLength(LIMITS.emailsPerAddressDay);
    t.later(DAY);
    expect((await next.owner()).emailsLeft).toBe(3);
  });

  it("caps one visitor at 10 a day, and a refused mail uses up nothing", async () => {
    const t = setup();
    for (let i = 0; i < LIMITS.emailsPerVisitorDay; i++) expect(await (await project(t, `c${i}@example.com`)).send()).toBe(200);
    const next = await project(t, "last@example.com");
    expect(await next.send()).toBe(429);
    expect((await next.owner()).emailsLeft).toBe(0);
    // The same project from somewhere else still has its full day.
    expect((await next.owner({ "test-visitor": "other" })).emailsLeft).toBe(3);
  });

  it("counts what is left and never stores the address as a key", async () => {
    const t = setup();
    const p = await project(t, "client@example.com");
    expect((await p.owner()).emailsLeft).toBe(3);
    await p.send();
    expect((await p.owner()).emailsLeft).toBe(2);
    expect(t.keys.some((key) => key.startsWith("mail-to:"))).toBe(true);
    for (const key of t.keys) expect(key).not.toMatch(/@|example/i);
  });
});
