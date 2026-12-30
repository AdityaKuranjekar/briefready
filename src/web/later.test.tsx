import { describe, expect, it } from "vitest";
import { reloadOnce, Safe, tryAgain } from "./later";

describe("tryAgain", () => {
  it("gets a file that was missing for a moment", async () => {
    let asked = 0;
    const answer = await tryAgain(async () => { if (++asked < 3) throw new Error("404"); return "part"; }, [0, 0, 0]);
    expect([answer, asked]).toEqual(["part", 3]);
  });
  it("stops after the last try", async () => {
    let asked = 0;
    await expect(tryAgain(async () => { asked++; throw new Error("404"); }, [0, 0])).rejects.toThrow("404");
    expect(asked).toBe(3);
  });
});

it("reloads once, then not again for a minute", () => {
  const kept = new Map<string, string>();
  const store = { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value) };
  let reloads = 0;
  const run = (now: number) => reloadOnce(store, () => { reloads++; }, now);
  expect([run(1_000_000), run(1_030_000), run(1_061_000), reloads]).toEqual([true, false, true, 2]);
});

it("a broken part becomes a short note", () => {
  expect(Safe.getDerivedStateFromError()).toEqual({ broken: true });
});
