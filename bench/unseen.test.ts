import { expect, test } from "vitest";
import { buildBrief } from "../src/engine/buildBrief";
import type { ItemType } from "../src/engine/types";
import { extractWithRules } from "../src/extract/rules";
import { displayLabel } from "../src/reply";
import data from "./unseen-cases.json";

/** Scores the local rules against labels fixed before the first run. See docs/EVAL.md. */
function score() {
  const found = { wrongClear: [] as string[], heldBack: [] as string[], notListed: [] as string[], falseWork: [] as string[] };
  let settled = 0, open = 0, absent = 0;
  for (const { id, message, ...key } of data.cases) {
    const items = buildBrief(message, extractWithRules(message)).items;
    const confirmed = new Set(items.filter((item) => displayLabel(item) === "confirmed" && item.evidence.length).map(({ type }) => type));
    settled += key.settled.length;
    open += key.open.length;
    absent += key.absent.length;
    for (const type of confirmed) if (!key.settled.includes(type)) found.wrongClear.push(id + ":" + type);
    for (const type of key.settled) if (!confirmed.has(type as ItemType)) found.heldBack.push(id + ":" + type);
    for (const type of key.open) if (!items.some((item) => item.type === type)) found.notListed.push(id + ":" + type);
    for (const type of key.absent) if (items.some((item) => item.type === type && item.evidence.length)) found.falseWork.push(id + ":" + type);
  }
  return { settled, open, absent, ...found };
}

test("25 AI-written messages", () => {
  const result = score();
  console.log(JSON.stringify(result, null, 1));
  expect(result.wrongClear.length).toBeLessThanOrEqual(Number(process.env.MAX_WRONG_CLEAR ?? 99));
});
