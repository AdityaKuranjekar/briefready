import { expect, it } from "vitest";
import cases from "./tradeHoldout.json";
import { checkTradeCase, type TradeCase } from "./tradeCases";

// Opt in to the frozen evaluation, so routine test runs do not reveal its results.
it.runIf(process.env.TRADE_HOLDOUT === "1")("reports the frozen trade holdout score", () => {
  expect(cases).toHaveLength(20);
  const results = (cases as TradeCase[]).map(checkTradeCase);
  const misses = results.flatMap((errors, index) => errors.length ? [{ case: index + 1, errors }] : []);
  console.log(`trade holdout: ${results.length - misses.length}/${results.length} passed`, JSON.stringify(misses));
  expect(misses.flatMap(({ errors }) => errors).filter((error) => error.startsWith("ungrounded Clear"))).toEqual([]);
});
