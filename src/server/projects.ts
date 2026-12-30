import { answerKind } from "../loop/answers";
import { type Added, append, type Entry, type EntryKind, makeReceipt, publicKeyOf, type Receipt, signedData } from "../loop/ledger";
import { decide, move, type LoopSignal } from "../loop/machine";
import {
  DEFAULT_RULES, LIMITS, type ClientReply, type ClientView, type EmailDraft, type LoopEvent, type LoopState,
  type Agreed, type OwnerAction, type OwnerView, type Proposal, type Rules, type Signoff, type Snapshot,
} from "../loop/types";
import * as check from "../loop/validate";
import { createCloudflareCounter, hashVisitor, type Counter, type CounterBinding } from "./counter";
import { createMailer, draftEmail, LINK, type Mailer, type MailEnv } from "./mail";

const DAY = 86_400_000;
const MINUTE = 60_000;
const MAX_BODY_BYTES = 128 * 1024;
const REQUESTS_PER_MINUTE = 60;
const KEPT = { proposals: 300, comments: 50, events: 200, clientKeys: 60 };
/** The record is never trimmed, so a project that reaches this takes no more changes except stop and sign-off. */
const MAX_ENTRIES = 2_000;

export interface RoomBinding {
  idFromName(name: string): unknown;
  get(id: unknown): { fetch(url: string, init: RequestInit): Promise<Response> };
}

export interface ProjectsEnv extends MailEnv {
  PROJECTS?: RoomBinding;
  GEMINI_API_KEY?: string;
  /** Private ECDSA P-256 key as JWK. Without it receipts are unsigned. */
  RECEIPT_KEY?: string;
}

export interface ProjectsDeps {
  counter: Counter;
  visitorKey: (request: Request) => string;
  now?: () => number;
  logger: (line: string) => void;
}

interface Room {
  id: string;
  origin: string;
  ownerHash: string;
  clientHashes: string[];
  state: LoopState;
  /** Where a rejected draft goes back to. */
  back: LoopState;
  snapshot: Snapshot;
  rules: Rules;
  round: number;
  clientEmail?: string;
  /** Set by the first mail our service sends. The address is fixed from then on. */
  mailed: boolean;
  /** When the client was last asked. Reminders count from here. */
  askedAt?: number;
  emails: { day: number; count: number };
  pending?: EmailDraft;
  proposals: (Proposal & { version: number; /** The question as the client saw it. */ ask?: string })[];
  comments: { at: number; text: string }[];
  events: LoopEvent[];
  signoff?: Signoff;
  /** Missing on projects made before the record existed. They go on without one. */
  chain?: Entry[];
  receipt?: Receipt;
  expiresAt: number;
}

const secretOf = (env: { GEMINI_API_KEY?: string; RESEND_API_KEY?: string }) => env.GEMINI_API_KEY || env.RESEND_API_KEY || "briefready";

class Refused extends Error {
  constructor(readonly code: string, readonly status: number) { super(code); }
}
const invalid = () => new Refused("invalid", 400);
const outOfDate = () => new Refused("out-of-date", 409);
const wrongKey = () => new Refused("wrong-key", 403);
const tooMany = () => new Refused("too-many-requests", 429);

const encoder = new TextEncoder();
const base64url = (bytes: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
const randomKey = (bytes = 32) => base64url(crypto.getRandomValues(new Uint8Array(bytes)));

async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** Both are SHA-256 hex, so the length is fixed and every character is always read. */
function sameHash(a: string, b: string): boolean {
  let difference = a.length ^ b.length;
  for (let index = 0; index < a.length; index++) difference |= a.charCodeAt(index) ^ b.charCodeAt(index);
  return difference === 0;
}

/** The first client key comes from the owner key, so the owner's drafts can show the link without storing it. */
async function firstClientKey(ownerKey: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", encoder.encode(ownerKey), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return base64url(await crypto.subtle.sign("HMAC", key, encoder.encode("briefready-client")));
}

const withLink = (body: string, room: Room, key: string) => body.replace(LINK, () => `${room.origin}/#c=${room.id}.${key}`);

interface RoomStorage {
  get<T>(key: string): Promise<T | undefined>;
  put(key: string, value: unknown): Promise<void>;
  deleteAll(): Promise<void>;
  setAlarm(time: number): Promise<void>;
  deleteAlarm(): Promise<void>;
}

export interface RoomDeps { mailer: Mailer; counter: Counter; now: () => number; logger: (line: string) => void }

interface Call { op: "create" | "owner" | "action" | "delete" | "client" | "reply" | "signoff"; id: string; key: string; origin: string; visitor: string; body?: unknown }

/** One project. Calls run one at a time, so a send can never race a reply. */
export class ProjectRoom {
  private queue: Promise<unknown> = Promise.resolve();
  private readonly deps: RoomDeps;
  private readonly secret: string;
  private readonly receiptKey?: string;
  /** Entries noted during this call, hashed into the record when it is saved. */
  private readonly unsealed = new WeakMap<Room, Added[]>();

  constructor(private readonly state: { storage: RoomStorage }, env: MailEnv & { COUNTERS?: CounterBinding; GEMINI_API_KEY?: string; RECEIPT_KEY?: string }, deps?: RoomDeps) {
    this.secret = secretOf(env);
    this.receiptKey = env.RECEIPT_KEY;
    this.deps = deps ?? {
      mailer: createMailer(env), counter: createCloudflareCounter(env.COUNTERS!), now: Date.now,
      logger: (line) => console.log(line),
    };
  }

  private inTurn<T>(run: () => Promise<T>): Promise<T> {
    const next = this.queue.then(run, run);
    this.queue = next.catch(() => {});
    return next;
  }

  fetch(request: Request): Promise<Response> {
    return this.inTurn(async () => {
      try {
        return Response.json(await this.run(await request.json() as Call));
      } catch (cause) {
        if (cause instanceof check.Invalid) return Response.json({ error: "invalid" }, { status: 400 });
        if (cause instanceof Refused) return Response.json({ error: cause.code }, { status: cause.status });
        throw cause;
      }
    });
  }

  alarm(): Promise<void> {
    return this.inTurn(async () => {
      const room = await this.state.storage.get<Room>("project");
      if (!room || room.expiresAt <= this.deps.now()) return this.erase();
      if (this.reminderAt(room) <= this.deps.now()) await this.remind(room);
      await this.save(room);
    });
  }

  private reminderAt(room: Room): number {
    const due = room.state === "waiting" && room.clientEmail && room.askedAt !== undefined && this.deps.mailer.ready &&
      decide(room.rules.freedom, "reminder") === "auto";
    return due ? room.askedAt! + room.rules.remindAfterDays * DAY : Infinity;
  }

  private record(room: Room, who: Added["who"], kind: EntryKind, data?: unknown): void {
    if (!room.chain) return;
    this.unsealed.set(room, [...this.unsealed.get(room) ?? [], { at: this.deps.now(), who, kind, data }]);
  }

  private async seal(room: Room): Promise<void> {
    for (const added of this.unsealed.get(room) ?? []) room.chain = await append(room.chain!, added);
    this.unsealed.delete(room);
  }

  private async save(room: Room): Promise<void> {
    await this.seal(room);
    await this.state.storage.put("project", room);
    await this.state.storage.setAlarm(Math.min(room.expiresAt, this.reminderAt(room)));
  }

  private async erase(): Promise<void> {
    await this.state.storage.deleteAlarm();
    await this.state.storage.deleteAll();
  }

  private async run(call: Call): Promise<object> {
    const now = this.deps.now();
    let room = await this.state.storage.get<Room>("project");
    if (call.op === "create") {
      if (room) throw outOfDate();
      const clientKey = await firstClientKey(call.key);
      room = {
        id: call.id, origin: call.origin, ownerHash: await sha256(call.key), clientHashes: [await sha256(clientKey)],
        state: "draft", back: "draft", snapshot: { version: 1, ...check.snapshot(call.body) }, rules: { ...DEFAULT_RULES },
        round: 0, mailed: false, emails: { day: 0, count: 0 }, proposals: [], comments: [],
        events: [{ at: now, by: "owner", what: "Project created" }], expiresAt: now + LIMITS.days * DAY, chain: [],
      };
      this.record(room, "owner", "project-created", room.snapshot);
      await this.save(room);
      return this.ownerView(room, call);
    }
    if (!room) throw new Refused("not-found", 404);
    if (room.expiresAt <= now) {
      await this.erase();
      throw new Refused("gone", 410);
    }
    const hash = await sha256(call.key);
    if (call.op === "owner" || call.op === "action" || call.op === "delete") {
      if (!sameHash(room.ownerHash, hash)) throw wrongKey();
      if (call.op === "delete") {
        await this.erase();
        return { ok: true };
      }
      if (call.op === "action") {
        const action = check.action(call.body);
        if (action.type !== "stop") this.checkRoom(room);
        await this.act(room, action, call);
        await this.save(room);
      }
      return this.ownerView(room, call);
    }
    if (!room.clientHashes.map((known) => sameHash(known, hash)).includes(true)) throw wrongKey();
    if (call.op === "reply") {
      this.checkRoom(room);
      await this.reply(room, check.reply(call.body));
    }
    if (call.op === "signoff") await this.sign(room, check.signature(call.body));
    if (call.op !== "client") await this.save(room);
    return this.clientView(room);
  }

  private checkRoom(room: Room): void {
    if ((room.chain?.length ?? 0) >= MAX_ENTRIES) throw tooMany();
  }

  private step(room: Room, signal: LoopSignal, by: LoopEvent["by"], what: string): void {
    const next = move(room.state, signal);
    if (!next) throw outOfDate();
    room.state = next;
    this.note(room, by, what);
  }

  private note(room: Room, by: LoopEvent["by"], what: string): void {
    room.events = [...room.events, { at: this.deps.now(), by, what }].slice(-KEPT.events);
  }

  private async act(room: Room, action: OwnerAction, { key: ownerKey, visitor }: Call): Promise<void> {
    if (room.state === "stopped") {
      if (action.type === "stop") return;
      throw outOfDate();
    }
    switch (action.type) {
      case "publish": {
        const { version, ...current } = room.snapshot;
        if (JSON.stringify(current) === JSON.stringify(action.snapshot)) return;
        this.step(room, "publish", "owner", "New version published");
        room.snapshot = { version: version + 1, ...action.snapshot };
        this.record(room, "owner", "version-published", room.snapshot);
        delete room.receipt;
        delete room.pending;
        delete room.signoff;
        return;
      }
      case "set-rules":
        room.rules = action.rules;
        this.record(room, "owner", "rules-changed", action.rules);
        return this.note(room, "owner", "Rules changed");
      case "set-client-email":
        if (room.mailed && action.email !== room.clientEmail) throw outOfDate();
        room.clientEmail = action.email;
        this.record(room, "owner", "client-email-set");
        return this.note(room, "owner", "Client email set");
      case "draft-email": {
        if (action.purpose === "signoff" && !this.anythingAgreed(room)) throw invalid();
        const { purpose } = action;
        const before = room.state === "needs-approval" ? room.back : room.state;
        if (purpose === "questions" && (room.round >= room.rules.maxRounds || !room.snapshot.questions.length)) throw outOfDate();
        if (purpose === "reminder" && (before !== "waiting" || room.askedAt === undefined)) throw outOfDate();
        this.record(room, "owner", "email-drafted", purpose);
        return this.draft(room, purpose, "owner", "Email drafted");
      }
      case "reject-email":
        if (room.pending?.id !== action.draftId) throw outOfDate();
        this.record(room, "owner", "email-rejected", room.pending.purpose);
        delete room.pending;
        room.state = room.back;
        this.note(room, "owner", "Draft rejected");
        return this.reviewed(room);
      case "approve-email": {
        const draft = room.pending;
        if (draft?.id !== action.draftId) throw outOfDate();
        if (action.sentBy === "service") {
          if (decide(room.rules.freedom, draft.purpose) === "owner-sends" || !this.deps.mailer.ready || !room.clientEmail) throw invalid();
          await this.count(room, visitor);
          const sent = await this.deps.mailer.send({
            to: room.clientEmail, subject: draft.subject, id: draft.id,
            text: withLink(draft.body, room, await firstClientKey(ownerKey)),
          });
          if (!sent) {
            await this.save(room);
            throw new Refused("unavailable", 503);
          }
          room.mailed = true;
        }
        this.step(room, draft.purpose === "signoff" ? "sent-signoff" : "sent", "owner",
          action.sentBy === "service" ? "Email sent" : "Owner sent the email");
        this.record(room, "owner", `${draft.purpose}-sent`,
          [draft.subject, draft.body, action.sentBy]);
        delete room.pending;
        room.askedAt = this.deps.now();
        if (draft.purpose === "questions") room.round++;
        return;
      }
      case "decide": {
        const proposal = room.proposals.find(({ id }) => id === action.proposalId);
        if (!proposal) throw outOfDate();
        if (proposal.kind === "open" && action.decision === "accepted") throw invalid();
        const fresh = !proposal.decided && proposal.version === room.snapshot.version;
        proposal.decided = action.decision;
        this.record(room, "owner", action.decision === "accepted" ? "answer-accepted" : "answer-kept-open",
          [proposal.questionId, proposal.text, proposal.version]);
        this.note(room, "owner", "Answer reviewed");
        this.reviewed(room);
        if (fresh && !this.toReview(room)) this.prepare(room);
        return;
      }
      case "stop":
        this.step(room, "stop", "owner", "Stopped");
        this.record(room, "owner", "stopped");
        delete room.pending;
    }
  }

  /** An answered project with nothing left to review is ready for sign-off. */
  private reviewed(room: Room): void {
    if (!this.toReview(room) && room.state === "answered" && room.proposals.length) this.step(room, "reviewed", "system", "Ready for sign-off");
  }

  private toReview(room: Room): number {
    return room.proposals.filter((entry) => entry.version === room.snapshot.version && !entry.decided).length;
  }

  private draft(room: Room, purpose: EmailDraft["purpose"], by: LoopEvent["by"], what: string): void {
    const before = room.state === "needs-approval" ? room.back : room.state;
    this.step(room, "draft", by, what);
    room.back = before;
    room.pending = { id: randomKey(12), ...draftEmail(purpose, room.snapshot, room.expiresAt, this.answered(room)) };
  }

  /** The last accepted answer to each question. One that is asked again in a newer version no longer counts. */
  private agreed(room: Room): Agreed[] {
    const { version, questions } = room.snapshot;
    const last = new Map(room.proposals.filter((entry) => entry.version === version || !questions.some(({ id }) => id === entry.questionId))
      .map((entry) => [entry.questionId, entry]));
    return [...last.values()].flatMap(({ ask, text, decided }) => ask && decided === "accepted" ? [{ ask, answer: text }] : []);
  }

  /** Nobody can sign for nothing: a confirmed point or an accepted answer comes first. */
  private anythingAgreed(room: Room): boolean {
    return room.snapshot.points.some(({ status }) => status === "confirmed") || this.agreed(room).length > 0;
  }

  /** Writes the next email and leaves it for the owner. Nothing is sent, accepted or signed here. */
  private prepare(room: Room): void {
    if (room.pending || (room.state !== "answered" && room.state !== "ready")) return;
    const answered = this.answered(room);
    const ask = room.round < room.rules.maxRounds && room.snapshot.questions.some(({ id }) => !answered.includes(id));
    // Sign-off waits until the owner has reviewed every answer.
    if (!ask && this.toReview(room)) return;
    const purpose = ask ? "questions" : "signoff";
    if (purpose === "signoff" && !this.anythingAgreed(room)) return;
    if (decide(room.rules.freedom, purpose) !== "refuse") this.draft(room, purpose, "system", "Next email prepared");
  }

  /** The daily limits on mail, narrowest first. A reminder has no visitor, because nobody asked for it just now. */
  private async limits(room: Room, day: number, visitor?: string): Promise<[string, number][]> {
    const list: [string, number][] = [];
    // The address is only ever counted as a keyed hash that changes every day.
    if (room.clientEmail) list.push([`mail-to:${await hashVisitor(room.clientEmail.toLowerCase(), day, this.secret)}`, LIMITS.emailsPerAddressDay]);
    if (visitor) list.push([`mail-visitor:${visitor}`, LIMITS.emailsPerVisitorDay]);
    list.push(["mail-all", LIMITS.emailsPerDayAll]);
    return list;
  }

  private async emailsLeft(room: Room, visitor: string): Promise<number> {
    const day = Math.floor(this.deps.now() / DAY) * DAY;
    const left = [room.rules.dailyEmails - (room.emails.day === day ? room.emails.count : 0)];
    for (const [key, limit] of await this.limits(room, day, visitor)) left.push(limit - (await this.deps.counter.read?.(key, day) ?? 0));
    return Math.max(0, Math.min(...left));
  }

  /** Counts one mail against the project, the client address, the visitor and everyone, for today. */
  private async count(room: Room, visitor?: string): Promise<void> {
    const day = Math.floor(this.deps.now() / DAY) * DAY;
    const used = room.emails.day === day ? room.emails.count : 0;
    if (used >= room.rules.dailyEmails) throw tooMany();
    const taken: [string, number][] = [];
    for (const [key, limit] of await this.limits(room, day, visitor)) {
      if (!await this.deps.counter.take(key, day, limit, day + DAY)) {
        // A refused mail must not use up the other limits.
        for (const [held, cap] of taken) await this.deps.counter.take(held, day, cap, day + DAY, -1);
        throw tooMany();
      }
      taken.push([key, limit]);
    }
    room.emails = { day, count: used + 1 };
  }

  /** Each reminder carries its own new key, because the earlier ones are only known as hashes. */
  private async remind(room: Room): Promise<void> {
    // Moved on before sending, so a failure waits for the next turn and never repeats at once.
    room.askedAt = this.deps.now();
    let outcome = "capped";
    try {
      await this.count(room);
      const key = randomKey();
      const [first, ...others] = room.clientHashes;
      room.clientHashes = [first!, ...[...others, await sha256(key)].slice(1 - KEPT.clientKeys)];
      await this.save(room);
      const draft = draftEmail("reminder", room.snapshot, room.expiresAt, this.answered(room));
      const sent = await this.deps.mailer.send({ to: room.clientEmail!, subject: draft.subject, text: withLink(draft.body, room, key) });
      outcome = sent ? "sent" : "failed";
      if (sent) {
        room.mailed = true;
        this.note(room, "system", "Reminder sent");
        // Sent by our service under the rule the owner set.
        this.record(room, "owner", "reminder-sent", [draft.subject, draft.body, "service"]);
      }
    } catch (cause) {
      if (!(cause instanceof Refused)) outcome = "failed";
    }
    this.deps.logger(JSON.stringify({ projectId: room.id, reminder: outcome, at: this.deps.now() }));
  }

  private answered(room: Room): string[] {
    return [...new Set(room.proposals
      .filter((entry) => entry.version === room.snapshot.version && entry.text.trim())
      .map((entry) => entry.questionId))];
  }

  private async reply(room: Room, reply: ClientReply): Promise<void> {
    const { version } = room.snapshot;
    if (reply.version !== version) throw outOfDate();
    const fresh = reply.answers.flatMap(({ questionId, text }) => {
      const question = room.snapshot.questions.find(({ id }) => id === questionId);
      if (!question) throw invalid();
      const last = [...room.proposals].reverse().find((entry) => entry.version === version && entry.questionId === questionId);
      return last?.text === text ? [] : [{ question, text, last }];
    });
    const comment = reply.comment?.trim() ? reply.comment : undefined;
    const newComment = comment !== undefined && !room.comments.some((entry) => entry.text === comment);
    // A repeat changes nothing.
    if (!fresh.length && !newComment) return;
    this.step(room, "replied", "client", "Client replied");
    delete room.pending;
    for (const { question, text, last } of fresh) {
      if (last && !last.decided) room.proposals.splice(room.proposals.indexOf(last), 1);
      room.proposals.push({
        id: randomKey(12), questionId: question.id, decisionId: question.decisionId, ask: question.ask, text, kind: answerKind(text), version,
      });
      this.record(room, "client", "answer-given", [question.id, text, version]);
    }
    room.proposals = room.proposals.slice(-KEPT.proposals);
    if (newComment) room.comments = [...room.comments, { at: this.deps.now(), text: comment }].slice(-KEPT.comments);
    if (newComment) this.record(room, "client", "comment-added", comment);
    // A comment alone can ask for anything, even to stop, so the owner reads it first.
    if (fresh.length) this.prepare(room);
  }

  private async sign(room: Room, { version, name }: { version: number; name: string }): Promise<void> {
    if (version !== room.snapshot.version) throw outOfDate();
    if (room.signoff?.name === name) return;
    if (!this.anythingAgreed(room)) throw invalid();
    this.step(room, "sign", "client", "Signed off");
    room.signoff = { name, version, at: this.deps.now(), digest: await sha256(JSON.stringify([room.snapshot, this.agreed(room)])) };
    if (!room.chain) return;
    const { title, points } = room.snapshot;
    const agreed = this.agreed(room);
    const confirmed = points.filter((point) => point.status === "confirmed");
    this.record(room, "client", "signed", signedData(title, confirmed, agreed));
    await this.seal(room);
    room.receipt = await makeReceipt(title, confirmed, room.chain, this.receiptKey, agreed);
  }

  private async ownerView(room: Room, { key: ownerKey, visitor }: Call): Promise<OwnerView> {
    const { id, state, snapshot, rules, round, clientEmail, pending, comments, events, signoff, receipt, expiresAt } = room;
    return {
      id, state, snapshot, rules, round, clientEmail, canEmail: this.deps.mailer.ready,
      ...(pending ? { pending: { ...pending, body: withLink(pending.body, room, await firstClientKey(ownerKey)) } } : {}),
      proposals: room.proposals.map(({ version: _, ask: __, ...proposal }) => proposal), agreed: this.agreed(room),
      comments, events, signoff, receipt, expiresAt, toReview: this.toReview(room), emailsLeft: await this.emailsLeft(room, visitor),
    };
  }

  private clientView(room: Room): ClientView {
    const { state, snapshot, signoff, receipt, expiresAt } = room;
    return { state, snapshot, answered: this.answered(room), agreed: this.agreed(room), signoff, receipt, expiresAt };
  }
}

async function readBody(request: Request): Promise<unknown> {
  const tooLarge = () => new Refused("body-too-large", 413);
  if (Number(request.headers.get("Content-Length") ?? 0) > MAX_BODY_BYTES) throw tooLarge();
  if (request.headers.get("Content-Type")?.split(";", 1)[0]?.trim().toLowerCase() !== "application/json") {
    throw new Refused("unsupported-media-type", 415);
  }
  const reader = request.body?.getReader();
  if (!reader) throw invalid();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0;
  let text = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BODY_BYTES) {
        void reader.cancel().catch(() => {});
        throw tooLarge();
      }
      text += decoder.decode(value, { stream: true });
    }
    return JSON.parse(text + decoder.decode()) as unknown;
  } catch (cause) {
    throw cause instanceof Refused ? cause : invalid();
  }
}

function checkSize(snapshot: unknown): void {
  if (encoder.encode(JSON.stringify(snapshot) ?? "").byteLength > LIMITS.snapshotBytes) throw new Refused("body-too-large", 413);
}

const PATH = /^\/api\/(?:projects(?:\/([\w-]{22})(\/actions)?)?|client\/([\w-]{22})(\/reply|\/signoff)?)$/;

function operation(method: string, match: RegExpExecArray): Call["op"] | undefined {
  const [path, project, actions, client, sub] = match;
  if (client) {
    if (!sub) return method === "GET" ? "client" : undefined;
    return method === "POST" ? sub === "/reply" ? "reply" : "signoff" : undefined;
  }
  if (actions) return method === "POST" ? "action" : undefined;
  if (project) return method === "GET" ? "owner" : method === "DELETE" ? "delete" : undefined;
  return path === "/api/projects" && method === "POST" ? "create" : undefined;
}

/** Serves /api/projects*, /api/client* and /api/receipt-key. */
export async function handleProjects(request: Request, env: ProjectsEnv, deps: ProjectsDeps): Promise<Response> {
  const now = deps.now ?? Date.now;
  const started = now();
  let op: Call["op"] | undefined;
  let projectId: string | undefined;
  let response: Response;
  try {
    const url = new URL(request.url);
    const origin = request.headers.get("Origin");
    const site = request.headers.get("Sec-Fetch-Site");
    if ((origin !== null && origin !== url.origin) || site === "cross-site" || site === "same-site" ||
      (origin === null && request.method !== "GET")) throw new Refused("forbidden-origin", 403);
    if (url.pathname === "/api/receipt-key" && request.method === "GET") {
      return Response.json({ key: await publicKeyOf(env.RECEIPT_KEY) }, { headers: { "Cache-Control": "no-store" } });
    }
    const match = PATH.exec(url.pathname);
    op = match ? operation(request.method, match) : undefined;
    if (!match || !op) throw new Refused("not-found", 404);
    if (!env.PROJECTS) throw new Refused("not-set-up", 503);

    const day = Math.floor(started / DAY) * DAY;
    const minute = Math.floor(started / MINUTE) * MINUTE;
    const visitor = await hashVisitor(deps.visitorKey(request), day, secretOf(env));
    if (!await deps.counter.take(`loop-minute:${visitor}`, minute, REQUESTS_PER_MINUTE, minute + MINUTE)) throw tooMany();

    let body = request.method === "POST" ? await readBody(request) : undefined;
    const client = op === "client" || op === "reply" || op === "signoff";
    let key = request.headers.get(client ? "X-Client-Key" : "X-Owner-Key") ?? "";
    projectId = match[1] ?? match[3];
    if (op === "create") {
      const given = body as { snapshot?: unknown } | null;
      if (!given || typeof given !== "object" || Object.keys(given).join() !== "snapshot") throw invalid();
      checkSize(given.snapshot);
      body = check.snapshot(given.snapshot);
      if (!await deps.counter.take(`loop-projects:${visitor}`, day, LIMITS.projectsPerVisitorDay, day + DAY)) throw tooMany();
      projectId = randomKey(16);
      key = randomKey();
    } else {
      if (!key || key.length > 100) throw wrongKey();
      if (op === "action") checkSize((body as { snapshot?: unknown } | null)?.snapshot);
    }

    const room = env.PROJECTS.get(env.PROJECTS.idFromName(projectId!));
    const call: Call = { op, id: projectId!, key, origin: url.origin, visitor, body };
    response = await room.fetch("https://room.internal/", { method: "POST", body: JSON.stringify(call) });
    if (op === "create" && response.ok) {
      response = Response.json({ id: projectId, ownerKey: key, clientKey: await firstClientKey(key), view: await response.json() });
    }
  } catch (cause) {
    const refused = cause instanceof Refused ? cause : cause instanceof check.Invalid ? invalid() : new Refused("unavailable", 503);
    response = Response.json({ error: refused.code }, { status: refused.status });
  }
  deps.logger(JSON.stringify({ route: op ?? "unknown", projectId, status: response.status, ms: Math.max(0, now() - started) }));
  const headers = new Headers(response.headers);
  headers.set("Cache-Control", "no-store");
  return new Response(response.body, { status: response.status, headers });
}
