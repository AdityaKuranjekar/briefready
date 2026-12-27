import { expect, test } from "vitest";
import { extractWithRules } from "../extract/rules";
import { buildBrief } from "./buildBrief";

test("the longest allowed message, full of requests, is still quick", () => {
  const source = "Email team@example.test. Need one-page site. WhatsApp orders. We will send photos.\n\n".repeat(100).slice(0, 6000);
  const points = extractWithRules(source);
  const started = performance.now();
  buildBrief(source, points);
  const spent = performance.now() - started;
  expect(spent).toBeLessThan(1000);
});
