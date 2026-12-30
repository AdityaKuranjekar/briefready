import { expect, it } from "vitest";
import { checkReceipt } from "../../loop/ledger";
import { exampleReceipt, tampered } from "./example";

it("the example is intact until one point is changed", async () => {
  const receipt = await exampleReceipt();
  expect(await checkReceipt(JSON.stringify(receipt), null)).toMatchObject({ problems: [], signature: "unsigned" });
  expect((await checkReceipt(JSON.stringify(tampered(receipt)), null)).problems).toEqual(["The title, a confirmed point or an agreed answer was changed after sign-off."]);
});
