import { expect, test } from "vitest";
import { buildBrief } from "../../src/engine/buildBrief";
import { compareBriefs, type ChangeRow } from "../../src/engine/compare";
import { extractWithRules } from "../../src/extract/rules";
import pairs from "./pairs.json";
import unseen from "./unseen.json";

interface Pair { id: string; before: string; later: string; expect: { change: string; type: string; has: string }[] }
const brief = (text: string) => buildBrief(text, extractWithRules(text));

export function score(set: Pair[]) {
  let found = 0;
  const missed: string[] = [];
  const wrong: string[] = [];
  for (const pair of set) {
    const rows = compareBriefs(brief(pair.before), brief(pair.before + "\n\n" + pair.later)).filter(({ change }) => change !== "unchanged");
    const left: ChangeRow[] = [...rows];
    for (const want of pair.expect) {
      const at = left.findIndex((row) => row.change === want.change && row.type === want.type &&
        (row.now ?? "").toLowerCase().includes(want.has.toLowerCase()) &&
        (row.type !== "pages" || row.title.toLowerCase().startsWith(want.has)));
      if (at < 0) missed.push(`${pair.id}: ${want.change} ${want.type} ${want.has}`);
      else {
        found++;
        left.splice(at, 1);
      }
    }
    wrong.push(...left.map((row) => `${pair.id}: ${row.change} ${row.title} "${row.now}"`));
  }
  return { found, missed, wrong };
}

test("20 made-up pairs: changes found, missed and wrongly reported", () => {
  const result = score(pairs);
  console.log(JSON.stringify(result, null, 2));
  expect(result.missed).toEqual([]);
  expect(result.wrong).toEqual([]);
});

// Written after the code, in other phrasings, and run once. It reports and does not gate.
test("8 later pairs", () => console.log("later pairs", JSON.stringify(score(unseen), null, 2)));
