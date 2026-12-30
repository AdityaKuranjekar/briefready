import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { append, checkReceipt, makeReceipt } from "../../loop/ledger";
import { ReceiptPage, ReceiptResult } from "./ReceiptPage";

const show = async (file: string) => renderToStaticMarkup(createElement(ReceiptResult, { checked: await checkReceipt(file, null) }));

describe("ReceiptPage", () => {
  it("says the file stays on this device", () => {
    expect(renderToStaticMarkup(createElement(ReceiptPage))).toContain("It is not uploaded.");
  });

  it("says intact and unsigned in plain words", async () => {
    const chain = await append([], { at: 0, who: "client", kind: "signed", data: ["Shop site", [], []] });
    const html = await show(JSON.stringify(await makeReceipt("Shop site", [], chain)));
    expect(html).toContain("The record is intact");
    expect(html).toContain("This receipt is unsigned");
  });

  it("says what is wrong", async () => {
    expect(await show("hello")).toContain("This is not a receipt file");
  });
});
