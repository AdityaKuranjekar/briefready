import { describe, expect, it } from "vitest";
import { follow, restStop } from "./autopilot";
import { SNAPS } from "./timeline";

describe("autopilot", () => {
  it("goes on after one small scroll, in either direction, and settles back after a slip", () => {
    expect([restStop(.03, 1, SNAPS)!.stop, restStop(.12, 1, SNAPS)!.stop]).toEqual([0, 1]);
    expect([restStop(.97, -1, SNAPS)!.stop, restStop(.88, -1, SNAPS)!.stop]).toEqual([1, 0]);
  });

  it("leaves a finished screen alone, and takes 750 to 1000 ms", () => {
    expect([0, 3, 6.5, 9].map((at) => restStop(at, 1, SNAPS))).toEqual([null, null, null, null]);
    const { time } = restStop(3.3, 1, SNAPS)!;
    expect(time).toBeGreaterThanOrEqual(750);
    expect(time).toBeLessThanOrEqual(1000);
  });

  it("never skips a screen: the sheets glide to the nearest sheet", () => {
    expect(restStop(6.2, 1, SNAPS)!.stop).toBe(6.5);
  });

  it("catches up the same way at 60 and 120 frames a second", () => {
    const rest = { at: 0, speed: 0 };
    expect(follow(follow(rest, 1, 8.333), 1, 8.333).at).toBeCloseTo(follow(rest, 1, 16.666).at, 6);
  });

  it("starts gently, never overshoots, and arrives", () => {
    let now = { at: 0, speed: 0 };
    const seen = [0];
    for (let i = 0; i < 60; i++) {
      now = follow(now, 1, 16.7);
      seen.push(now.at);
    }
    expect(seen[1]!).toBeLessThan(seen[2]! - seen[1]!);
    expect(seen.every((at, i) => at <= 1 && (!i || at >= seen[i - 1]!))).toBe(true);
    expect(now.at).toBeGreaterThan(.999);
  });
});
