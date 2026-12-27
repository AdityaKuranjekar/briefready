/** Held-back cases, written before the code. This reports a score and never fails on a wrong answer. */
import { expect, it } from "vitest";
import held from "./holdout.json";
import { run } from "./run";

it("reports the held-back score", () => {
  const wrong: string[] = [];
  for (const c of held) {
    const raw = run(c);
    const got = c.fn === "answers" ? Object.keys(raw as object).sort()
      : c.fn === "checks" ? [...new Set((raw as string[]).map((found) => found.split(":")[0]))].sort() : raw as string[];
    const ok = JSON.stringify(got) === JSON.stringify(c.expect);
    if (!ok) wrong.push(`${c.id} expected ${JSON.stringify(c.expect)} got ${JSON.stringify(raw)}`);
  }
  console.log(`held-back: ${held.length - wrong.length}/${held.length}\n${wrong.join("\n")}`);
  expect(held).toHaveLength(15);
});
