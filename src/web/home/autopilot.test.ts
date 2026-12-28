import { describe, expect, it } from "vitest";
import { follow, restStop } from "./autopilot";
import { SNAPS } from "./timeline";

describe("autopilot", () => {
  it("goes on once a quarter is passed, in either direction, and otherwise goes back", () => {
    expect([restStop(.2, 1, SNAPS)!.stop, restStop(.3, 1, SNAPS)!.stop]).toEqual([0, 1]);
    expect([restStop(.8, -1, SNAPS)!.stop, restStop(.7, -1, SNAPS)!.stop]).toEqual([1, 0]);
  });

  it("leaves a finished screen alone, and takes 500 to 700 ms", () => {
    expect([0, 3, 6.5, 9].map((at) => restStop(at, 1, SNAPS))).toEqual([null, null, null, null]);
    const { time } = restStop(3.3, 1, SNAPS)!;
    expect(time).toBeGreaterThanOrEqual(500);
    expect(time).toBeLessThanOrEqual(700);
  });

  it("never skips a screen: the sheets glide to the nearest sheet", () => {
    expect(restStop(6.2, 1, SNAPS)!.stop).toBe(6.5);
  });

  it("catches up the same way at 60 and 120 frames a second", () => {
    expect(follow(follow(0, 1, 8.333), 1, 8.333)).toBeCloseTo(follow(0, 1, 16.666));
  });
});
