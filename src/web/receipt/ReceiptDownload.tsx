import type { Receipt } from "../../loop/ledger";
import { Button } from "../Buttons";

/** Saves the receipt as a file the person keeps. The project is erased after 14 days, the file is not. */
export function ReceiptDownload({ receipt }: { receipt: Receipt }) {
  function save() {
    const url = URL.createObjectURL(new Blob([JSON.stringify(receipt, null, 2)], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "briefready-receipt.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
  return (
    <p>
      <Button className="line" onClick={save}>Download receipt</Button>{" "}
      <a href="#receipt" target="_blank" rel="noreferrer" className="txt">Check a receipt</a>
      {!receipt.signature && <span className="quiet"> This receipt is unsigned.</span>}
    </p>
  );
}
