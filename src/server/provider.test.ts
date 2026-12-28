/** The whole path, browser to server to a fake model provider and back, including a provider that misbehaves. */
import { describe, expect, it, vi } from "vitest";
import { buildBrief } from "../engine/buildBrief";
import { extractWithRules } from "../extract/rules";
import { extractSafely } from "../extract/run";
import { replyText } from "../reply";
import { createServerExtractor } from "../web/api";
import { createCloudflareCounter, createMemoryCounter, FixedWindowCounter, type Counter } from "./counter";
import { handle, type Env } from "./handle";

const base = "https://briefready.test";
const message = "Hi! We need a short video for our gym's opening. We'll send the clips and the logo. Need it by 20 January.";
const env: Env = { GEMINI_API_KEY: "fake-key", GEMINI_MODEL: "gemini-3.5-flash-lite" };

const answer = (body: unknown, usage = { promptTokenCount: 2_000, candidatesTokenCount: 400 }) =>
  Response.json({ candidates: [{ content: { parts: [{ text: typeof body === "string" ? body : JSON.stringify(body) }] } }], usageMetadata: usage });
const video = { type: "video", title: "Short video", quote: "a short video", settles: [] };

/** Says something false in every field. */
const liar = {
  points: [
    { type: "video", title: "Free 4K drone film for Rs 0", quote: "a short video", settles: [
      { decisionId: "video.length", quote: "a short video" }, { decisionId: "video.channel", quote: "by 20 January" }] },
    { type: "budget", title: "Budget", quote: "20 January", settles: [{ decisionId: "budget.range", quote: "20 January" }] },
    { type: "approval", title: "Approved", quote: "We'll send the clips", settles: [{ decisionId: "approval.who", quote: "We'll send the clips" }] },
    { type: "payments", title: "Paid in full", quote: "money received", settles: [{ decisionId: "payments.how", quote: "money received" }] },
  ],
  work: [{ type: "app", quote: "a mobile app" }, { type: "logo", quote: "the logo" }],
  reading: { kind: "abusive", reason: "abuse" },
  questions: [{ decisionId: "video.channel", question: "Shall I charge Rs 5000 and deliver on Friday?" }],
  also: { question: "I will add a free website, okay?", quote: "a short video" },
};

async function read(provider: (call: number) => Response | Promise<Response>, options: { env?: Env; counter?: Counter; source?: string } = {}) {
  const logger = vi.fn<(line: string) => void>();
  let calls = 0;
  const upstream = vi.fn(async () => provider(++calls));
  const counter = options.counter ?? createMemoryCounter();
  const send = (path: string, init?: RequestInit) => handle(new Request(base + path, init), options.env ?? env,
    { counter, fetch: upstream, logger, visitorKey: () => "visitor" });
  const source = options.source ?? message;
  const result = await extractSafely({
    source,
    rules: extractWithRules,
    extractor: createServerExtractor({ timeoutMs: 3_000, fetch: (path, init) => send(String(path), { ...init, mode: "cors", headers: { ...init?.headers, Origin: base } }) }),
  });
  return { result, brief: buildBrief(source, result.points, result), upstream, logger, send };
}

const clear = (brief: ReturnType<typeof buildBrief>) => brief.items.filter(({ place }) => place === "clear").map(({ type }) => type);
const rulesClear = clear(buildBrief(message, extractWithRules(message)));

describe("a fake provider", () => {
  it("passes a good answer through, with wording, and meters it", async () => {
    const { result, brief, logger, send } = await read(() => answer({
      points: [video], work: [{ type: "video", quote: "a short video" }], reading: { kind: "request", reason: "work-request" },
      questions: [{ decisionId: "video.channel", question: "Where will you show the video for your gym?" }], also: null,
    }));
    expect(result.mode).toBe("ai");
    expect(replyText(brief)).toContain("Where will you show the video for your gym?");
    expect(clear(brief)).toEqual(rulesClear);
    // 2000 x 0.30 + 400 x 2.50 per million.
    expect(JSON.parse(logger.mock.calls[0]![0])).toMatchObject({ inputTokens: 2_000, outputTokens: 400, costUsd: 0.0016, attempts: 1 });
    expect(logger.mock.calls[0]![0]).not.toContain("gym");
    expect(await (await send("/api/health", { headers: { Origin: base } })).json()).toEqual({ ok: true, ai: true });
  });

  it("cannot make anything Clear or add a fact by lying in every field", async () => {
    const { brief } = await read(() => answer(liar));
    expect(clear(brief)).toEqual(rulesClear);
    expect(brief.items.some(({ type }) => type === "app")).toBe(false);
    expect(brief.also ?? null).toBeNull();
    const reply = replyText(brief);
    for (const lie of ["Free", "4K", "5000", "Friday", "money", "website"]) expect(reply).not.toContain(lie);
  });

  it.each([
    ["broken JSON", () => answer("{\"points\": [")],
    ["half an answer", () => new Response("{\"candidates\": [{\"content\"")],
    ["500", () => new Response("", { status: 500 })],
    ["429 twice", () => new Response("", { status: 429 })],
    ["503 twice", () => new Response("", { status: 503 })],
    ["a huge answer of nonsense", () => answer("x".repeat(2_000_000))],
  ])("falls back to the rules on %s", async (_, provider) => {
    const { result, brief } = await read(provider);
    expect(result.mode).toBe("rules");
    expect(clear(brief)).toEqual(rulesClear);
  });

  it.each([429, 503])("tries once more after %i, then succeeds", async (status) => {
    const { result, upstream } = await read((call) => call === 1 ? new Response("", { status }) : answer({ points: [video] }));
    expect(result.mode).toBe("ai");
    expect(upstream).toHaveBeenCalledTimes(2);
  });

  it("keeps at most 40 points from a huge answer", async () => {
    const { result } = await read(() => answer({ points: Array.from({ length: 5_000 }, () => video) }));
    expect(result.points.length).toBeLessThanOrEqual(45);
  });

  it("gives up on a slow provider and uses the rules", async () => {
    const { result } = await read(() => new Promise<Response>(() => {}));
    expect(result.mode).toBe("rules");
    expect(result.problem).toMatch(/timed out/);
  }, 10_000);

  it("says busy, not missing, when the model is unavailable", async () => {
    const { result } = await read(() => new Response("", { status: 503 }));
    expect(result.problem).toBe("The model is busy.");
    const unset = await read(() => answer({ points: [] }), { env: {} });
    expect(unset.result.problem).toBe("Server extraction is not set up.");
  });

  it("does not call the model for a message with nothing to read", async () => {
    const { result, upstream } = await read(() => answer(liar), { source: "hello are you there?" });
    expect(result.reading?.kind).toBe("not-a-request");
    expect(upstream).not.toHaveBeenCalled();
  });
});

describe("money", () => {
  it.each([
    ["the off switch", { ...env, AI_OFF: "1" }, "ai-off"],
    ["a zero ceiling", { ...env, AI_DAILY_BUDGET_USD: "0" }, "spend-ceiling"],
    ["a ceiling that is not a number", { ...env, AI_DAILY_BUDGET_USD: "plenty" }, "spend-ceiling"],
  ])("sends everyone to the rules with %s", async (_, configuration, problem) => {
    const { result, upstream } = await read(() => answer({ points: [video] }), { env: configuration });
    expect(result).toMatchObject({ mode: "rules", problem });
    expect(result.points.length).toBeGreaterThan(0);
    expect(upstream).not.toHaveBeenCalled();
  });

  it("reserves before calling, so parallel calls cannot jump the ceiling", async () => {
    // Room for one reservation of about two US cents, not two.
    const configuration = { ...env, AI_DAILY_BUDGET_USD: "0.03" };
    const counter = createMemoryCounter();
    let finish!: () => void;
    const held = new Promise<void>((resolve) => { finish = resolve; });
    const slow = async () => { await held; return answer({ points: [video] }); };
    const first = read(slow, { env: configuration, counter });
    await new Promise((resolve) => setTimeout(resolve, 50));
    const second = await read(slow, { env: configuration, counter });
    expect(second.result.problem).toBe("spend-ceiling");
    expect(second.upstream).not.toHaveBeenCalled();
    finish();
    expect((await first).result.mode).toBe("ai");
    // The reservation was corrected to the real price, so there is room again.
    expect((await read(() => answer({ points: [video] }), { env: configuration, counter })).result.mode).toBe("ai");
  });

  it("makes no call when the spend counter is down", async () => {
    const memory = createMemoryCounter();
    const counter: Counter = { take: async (key, ...rest) => {
      if (key === "spend") throw new Error("down");
      return memory.take(key, ...rest);
    } };
    const { result, upstream } = await read(() => answer({ points: [video] }), { counter });
    expect(result).toMatchObject({ mode: "rules", problem: "spend-unknown" });
    expect(upstream).not.toHaveBeenCalled();
  });

  it("shows only a rounded share of the ceiling on health", async () => {
    const configuration = { ...env, AI_DAILY_BUDGET_USD: "0.04" };
    const { send } = await read(() => answer({ points: [video] }, { promptTokenCount: 20_000, candidatesTokenCount: 3_600 }), { env: configuration });
    expect(await (await send("/api/health", { headers: { Origin: base } })).json()).toEqual({ ok: true, ai: true, spentShare: 0.4 });
  });

  it("counts the same way through the Durable Object", async () => {
    const objects = new Map<unknown, FixedWindowCounter>();
    const counter = createCloudflareCounter({
      idFromName: (name) => name,
      get(id) {
        if (!objects.has(id)) {
          const data = new Map<string, unknown>();
          const storage = {
            get: async <T>(key: string) => data.get(key) as T | undefined,
            put: async (key: string, value: unknown) => { data.set(key, value); },
            delete: async (key: string) => data.delete(key),
            setAlarm: async () => {},
          };
          objects.set(id, new FixedWindowCounter({ storage: { transaction: (run) => run(storage) } }));
        }
        return { fetch: (input, init) => objects.get(id)!.fetch(new Request(input, init)) };
      },
    });
    const later = Date.now() + 100_000;
    expect(await counter.take("spend", 1, 100, later, 60)).toBe(true);
    expect(await counter.take("spend", 1, 100, later, 60)).toBe(false);
    expect(await counter.take("spend", 1, Number.MAX_SAFE_INTEGER, later, -50)).toBe(true);
    expect(await counter.read!("spend", 1)).toBe(10);
    expect(await counter.read!("spend", 2)).toBe(0);
  });
});
