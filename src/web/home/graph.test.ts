import { describe, expect, it } from "vitest";
import { trades } from "../trades";
import { jobsFor, UNSURE, type Picks } from "./graph";

const words = trades.Logo.words;
const read = (picks: Picks) => jobsFor(words, picks);

describe("the 27 jobs", () => {
  it("counts down 27, 9, 3, 1 as phrases are read, in any order", () => {
    const picks = [[null, null, null], [null, 2, null], [0, 2, null], [0, 2, 1]];
    expect(picks.map((each) => read(each).count)).toEqual([27, 9, 3, 1]);
  });

  it.each([
    [[UNSURE, UNSURE, UNSURE], 27, 3],
    [[1, UNSURE, 2], 3, 1],
    [[1, 0, 2], 1, 0],
    [[null, null, null], 27, 0],
  ])("%j leaves %i jobs and %i questions for the client", (picks, count, questions) => {
    expect(read(picks).count).toBe(count);
    expect(read(picks).questions).toHaveLength(questions);
  });

  it("keeps only the branches that agree, with all of an unsure phrase's", () => {
    expect(read([1, 0, 2]).branches).toEqual([11]);
    expect(read([1, UNSURE, 2]).branches).toEqual([11, 14, 17]);
    expect(read([1, UNSURE, 2]).questions).toEqual([{ phrase: 1, text: words[1].client }]);
  });

  it("drops a question when its phrase is taken back", () => {
    expect(read([UNSURE, UNSURE, null]).questions).toHaveLength(2);
    expect(read([UNSURE, null, null]).questions).toEqual([{ phrase: 0, text: words[0].client }]);
  });

  it("is done only when all three phrases are answered or marked unsure", () => {
    expect(read([0, UNSURE, null]).done).toBe(false);
    expect(read([0, UNSURE, 1]).done).toBe(true);
  });
});
