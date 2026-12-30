import { describe, expect, it } from "vitest";
import { strand, STRANDS } from "./gather";

describe("the 27 strands at the end", () => {
  it("all end at the paste box", () => {
    for (let k = 0; k < STRANDS; k++) expect(strand(k, 1440, 900, [700, 400], 1).at(-1)!.map(Math.round)).toEqual([700, 400]);
  });

  it("has not left the edge before the scene opens", () => {
    expect(strand(0, 1440, 900, [700, 400], 0).every(([x]) => x > 1440)).toBe(true);
    expect(strand(0, 390, 844, [200, 400], 0).every(([, y]) => y === 754)).toBe(true);
  });
});
