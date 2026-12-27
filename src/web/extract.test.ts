import { afterEach, describe, expect, it, vi } from "vitest";
import { extractWithRules } from "../extract/rules";
import { extractMessage, startReading } from "./extract";

const source = "We need a contact form.";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("reading a message", () => {
  it.each([
    [429, "visitor-minute-limit", "you read several messages quickly; wait a minute for AI"],
    [429, "visitor-daily-limit", "today's AI readings for you are used up"],
    [429, "shared-daily-limit", "today's shared AI readings are used up"],
    [503, "unavailable", "AI isn't set up here"],
    [502, "timeout", "AI took too long"],
  ])("uses the error code %s %s for the reason", async (status, error, reason) => {
    vi.stubGlobal("fetch", async () => Response.json({ error }, { status }));
    await expect(extractMessage(source)).resolves.toEqual({ mode: "rules", reason, points: extractWithRules(source) });
  });

  it.each([
    ["timeout", "AI took too long"],
    ["privacy-blocked", "the server detected private details"],
  ])("shows the server rules reason for %s", async (problem, reason) => {
    const points = extractWithRules(source);
    vi.stubGlobal("fetch", async () => Response.json({ points, mode: "rules", problem }));
    await expect(extractMessage(source)).resolves.toEqual({ points, mode: "rules", reason });
  });

  it.each([
    [404, "AI isn't set up here"],
    [429, "the reading limit was reached"],
    [503, "AI was unavailable"],
    [504, "AI took too long"],
    [0, "you were offline"],
  ])("keeps a plain fallback reason for status %s", async (status, reason) => {
    vi.stubGlobal("fetch", async () => {
      if (!status) throw new Error("network failure");
      return new Response(null, { status });
    });
    await expect(extractMessage(source)).resolves.toEqual({ mode: "rules", reason, points: extractWithRules(source) });
  });

  it("offers a quick reading after six seconds and ignores a late AI result", async () => {
    vi.useFakeTimers();
    let finish!: (response: Response) => void;
    let signal: AbortSignal | null | undefined;
    vi.stubGlobal("fetch", (_: string, init?: RequestInit) => {
      signal = init?.signal;
      return new Promise<Response>((resolve) => { finish = resolve; });
    });
    const offer = vi.fn();
    const reading = startReading(source, offer);
    await vi.advanceTimersByTimeAsync(5_999);
    expect(offer).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(offer).toHaveBeenCalledOnce();
    reading.useQuickReading();
    await expect(reading.result).resolves.toEqual({ mode: "rules", reason: "AI took too long", points: extractWithRules(source) });
    expect(signal?.aborted).toBe(true);
    finish(Response.json({ points: [{ type: "form", title: "Contact form", quote: "contact form", settles: [] }] }));
    await vi.runAllTimersAsync();
    await expect(reading.result).resolves.toMatchObject({ mode: "rules" });
  });

  it("keeps a completed AI reading and never offers the quick reading", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", async () => Response.json({ points: [{ type: "form", title: "Contact form", quote: "contact form", settles: [] }] }));
    const offer = vi.fn();
    const reading = startReading(source, offer);
    await expect(reading.result).resolves.toMatchObject({ mode: "ai" });
    await vi.advanceTimersByTimeAsync(6_000);
    expect(offer).not.toHaveBeenCalled();
  });
});
