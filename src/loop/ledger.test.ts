import { beforeAll, describe, expect, it } from "vitest";
import { createMemoryCounter } from "../server/counter";
import { handleProjects, ProjectRoom, type ProjectsEnv } from "../server/projects";
import { append, checkReceipt, type Entry, makeReceipt, publicKeyOf, type Receipt } from "./ledger";
import type { ClientView, OwnerView, SharedPoint } from "./types";

const points: SharedPoint[] = [
  { id: "p1", title: "Five pages", status: "confirmed", quote: "five pages" },
  { id: "p2", title: "Payments", status: "unclear" },
];

async function newKey() {
  const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  return JSON.stringify(await crypto.subtle.exportKey("jwk", pair.privateKey));
}

let privateKey: string;
let publicKey: JsonWebKey;
let chain: Entry[] = [];
let receipt: Receipt;

beforeAll(async () => {
  privateKey = await newKey();
  publicKey = (await publicKeyOf(privateKey))!;
  for (const [who, kind] of [["owner", "project-created"], ["owner", "questions-sent"], ["client", "answer-given"], ["owner", "answer-accepted"], ["client", "signed"]] as const) {
    chain = await append(chain, { at: chain.length + 1, who, kind, data: kind === "signed" ? ["Shop site", [["p1", "Five pages", "confirmed", "five pages"]], []] : "secret words" });
  }
  receipt = await makeReceipt("Shop site", points, chain, privateKey);
});

/** The receipt after someone edits the file. */
async function tampered(change: (copy: Receipt) => void, key: JsonWebKey | null = publicKey) {
  const copy = structuredClone(receipt);
  change(copy);
  return checkReceipt(JSON.stringify(copy), key);
}

describe("receipt", () => {
  it("is intact and ours, with confirmed points only and no text in the chain", async () => {
    expect(await tampered(() => {})).toMatchObject({ problems: [], signature: "ours" });
    expect(receipt.points.map((point) => point.id)).toEqual(["p1"]);
    expect(JSON.stringify(receipt.chain)).not.toContain("secret words");
  });

  it("names the entry with one changed character", async () => {
    const checked = await tampered((copy) => { copy.chain[2]!.who = "owner"; });
    expect(checked.problems).toEqual(["Entry 3 (line 3) was changed."]);
    const content = await tampered((copy) => {
      const entry = copy.chain[1]!;
      entry.content = (entry.content[0] === "a" ? "b" : "a") + entry.content.slice(1);
    });
    expect(content.problems).toEqual(["Entry 2 (line 2) was changed."]);
  });

  it("notices one changed character in the title or a point", async () => {
    for (const change of [(copy: Receipt) => { copy.title = "Shop sitf"; }, (copy: Receipt) => { copy.points[0]!.quote = "nine pages"; }]) {
      expect(await tampered(change)).toMatchObject({ problems: ["The title, a confirmed point or an agreed answer was changed after sign-off."], signature: "not-ours" });
    }
  });

  it("names dropped, swapped and added entries", async () => {
    expect((await tampered((c) => { c.chain.splice(1, 1); })).problems).toEqual(["Entry 2 was removed."]);
    expect((await tampered((c) => { c.chain.splice(1, 2); })).problems).toEqual(["Entries 2 to 3 were removed."]);
    expect((await tampered((c) => { [c.chain[1], c.chain[2]] = [c.chain[2]!, c.chain[1]!]; })).problems)
      .toEqual(["The order was changed: entries 3, 2 are out of place."]);
    expect((await tampered((c) => { c.chain.splice(2, 0, c.chain[1]!); })).problems).toEqual(["An entry was added: there are two entries numbered 2."]);
    expect((await tampered((c) => { c.chain.pop(); })).problems[0]).toContain("Entries at the end were removed");
    const extra = (await append(chain, { at: 9, who: "owner", kind: "stopped", data: null })).at(-1)!;
    expect((await tampered((c) => { c.chain.push(extra); })).problems).toEqual(["Entry 6 was added after the record was closed."]);
    expect((await tampered((c) => { Object.assign(c.chain[0]!, { note: "x" }); })).problems[0]).toContain("added, removed or renamed");
  });

  it("notices an entry rewritten with a fresh hash", async () => {
    const other = await append(chain.slice(0, 1), { at: 2, who: "owner", kind: "rules-changed", data: null });
    expect((await tampered((c) => { c.chain[1] = other[1]!; })).problems).toEqual(["Entry 2 was changed or replaced: entry 3 no longer follows it."]);
  });

  it("says when the key is wrong, missing or out of reach", async () => {
    const wrong = await publicKeyOf(await newKey());
    expect(await tampered(() => {}, wrong)).toMatchObject({ problems: [], signature: "not-ours" });
    expect(await tampered(() => {}, null)).toMatchObject({ problems: [], signature: "unchecked" });
    for (const key of [undefined, "", "not json"]) {
      const unsigned = await makeReceipt("Shop site", points, chain, key);
      expect(await checkReceipt(JSON.stringify(unsigned), publicKey)).toMatchObject({ problems: [], signature: "unsigned" });
    }
  });

  it("refuses other files", async () => {
    for (const file of ["", "hello", "{}", "[1]", "null"]) {
      expect((await checkReceipt(file, publicKey)).problems[0]).toContain("not a receipt file");
    }
  });
});

const base = "https://briefready.test";
const snapshot = { title: "Shop site", points, questions: [{ id: "q1", decisionId: "pages.list", ask: "Which pages?", options: [] }] };

function server(receiptKey?: string) {
  const values = new Map<string, unknown>();
  const counter = createMemoryCounter();
  const room = new ProjectRoom({
    storage: {
      get: async <T>(key: string) => structuredClone(values.get(key)) as T | undefined,
      put: async (key: string, value: unknown) => { values.set(key, structuredClone(value)); },
      deleteAll: async () => { values.clear(); },
      setAlarm: async () => {},
      deleteAlarm: async () => {},
    },
  }, { RECEIPT_KEY: receiptKey }, { mailer: { ready: false, send: async () => false }, counter, now: Date.now, logger: () => {} });
  const env: ProjectsEnv = {
    RECEIPT_KEY: receiptKey,
    PROJECTS: { idFromName: (name) => name, get: () => ({ fetch: (url, init) => room.fetch(new Request(url, init)) }) },
  };
  async function call<T>(method: string, path: string, key = "", body?: unknown) {
    const response = await handleProjects(new Request(base + path, {
      method, headers: { Origin: base, "Content-Type": "application/json", "X-Owner-Key": key, "X-Client-Key": key },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }), env, { counter, visitorKey: () => "v", logger: () => {} });
    return await response.json() as T;
  }
  async function signed(beforeSigning = () => {}) {
    const made = await call<{ id: string; ownerKey: string; clientKey: string }>("POST", "/api/projects", "", { snapshot });
    beforeSigning();
    const act = (action: object) => call<OwnerView>("POST", `/api/projects/${made.id}/actions`, made.ownerKey, action);
    const send = async (purpose: string) => {
      const draft = await act({ type: "draft-email", purpose });
      await act({ type: "approve-email", draftId: draft.pending!.id, sentBy: "owner" });
    };
    await act({ type: "set-rules", rules: { freedom: 1, dailyEmails: 3, remindAfterDays: 3, maxRounds: 4 } });
    await send("questions");
    await call("POST", `/api/client/${made.id}/reply`, made.clientKey, { version: 1, answers: [{ questionId: "q1", text: "Home and shop" }] });
    const { proposals } = await call<OwnerView>("GET", `/api/projects/${made.id}`, made.ownerKey);
    await act({ type: "decide", proposalId: proposals[0]!.id, decision: "accepted" });
    await send("signoff");
    const client = await call<ClientView>("POST", `/api/client/${made.id}/signoff`, made.clientKey, { version: 1, name: "Example Client" });
    const owner = await call<OwnerView>("GET", `/api/projects/${made.id}`, made.ownerKey);
    return { made, act, client, owner };
  }
  return { call, signed, values };
}

describe("the server", () => {
  it("records the loop and gives both sides a receipt that checks out", async () => {
    const t = server(privateKey);
    const { client, owner, made, act } = await t.signed();
    expect(client.receipt).toEqual(owner.receipt);
    expect(client.receipt!.chain.map((entry) => entry.kind)).toEqual([
      "project-created", "rules-changed", "email-drafted", "questions-sent", "answer-given", "answer-accepted",
      "email-drafted", "signoff-sent", "signed",
    ]);
    expect(JSON.stringify(client.receipt!.chain)).not.toContain("Home and shop");
    const { key } = await t.call<{ key: JsonWebKey }>("GET", "/api/receipt-key");
    expect(key).not.toHaveProperty("d");
    expect(await checkReceipt(JSON.stringify(client.receipt), key)).toMatchObject({ problems: [], signature: "ours" });

    expect((await act({ type: "publish", snapshot: { ...snapshot, title: "New" } })).receipt).toBeUndefined();
    await t.call("DELETE", `/api/projects/${made.id}`, made.ownerKey);
    expect(t.values.size).toBe(0);
  });

  it("makes an unsigned receipt with no key", async () => {
    const t = server();
    const { client } = await t.signed();
    expect(client.receipt!.signature).toBeNull();
    expect(await t.call("GET", "/api/receipt-key")).toEqual({ key: null });
  });

  it("lets a project without a record carry on", async () => {
    const t = server(privateKey);
    const { client } = await t.signed(() => { delete (t.values.get("project") as { chain?: unknown }).chain; });
    expect(client.state).toBe("signed");
    expect(client.receipt).toBeUndefined();
    expect(t.values.get("project")).not.toHaveProperty("chain");
  });
});
