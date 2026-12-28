import { describe, expect, it } from "vitest";
import { dive, forkAt, LAST, reveal, sheetAt, SNAPS } from "./timeline";

describe("the page's clock", () => {
  it("opens each scene once, and never while a fork or the reply is being read", () => {
    for (let scene = 1; scene <= 5; scene++) {
      expect(reveal(scene, 0)).toBe(0);
      expect(reveal(scene, LAST)).toBe(1);
    }
    for (const at of [1, 2, 3, 4, 5, 6, 8, 9]) {
      expect([1, 2, 3, 4, 5].map((scene) => reveal(scene, at)).every((open) => open === 0 || open === 1), String(at)).toBe(true);
    }
  });

  it("switches in one step without motion", () => {
    expect([reveal(1, .4, true), reveal(1, .6, true)]).toEqual([0, 1]);
  });

  it("names the fork on screen and the sheet held up", () => {
    expect([0, 1, 2, 3, 4, 1.5].map(forkAt)).toEqual([-1, 0, 1, 2, -1, -1]);
    expect([4, 5, 5.5, 6, 6.5, 7].map(sheetAt)).toEqual([0, 0, 1, 2, 3, 4]);
    expect([dive(0), dive(2), dive(9)]).toEqual([0, 1, 2]);
    expect(SNAPS.at(-1)).toBe(LAST);
  });
});
