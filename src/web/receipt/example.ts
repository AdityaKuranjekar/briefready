import { append, type Added, type Entry, makeReceipt, type Receipt, signedData } from "../../loop/ledger";
import type { SharedPoint } from "../../loop/types";

const TITLE = "Bakery website (example)";
const POINTS: SharedPoint[] = [
  { id: "p1", title: "4 page website", status: "confirmed", quote: "Home, menu, about and contact" },
  { id: "p2", title: "Orders on WhatsApp", status: "confirmed", quote: "A WhatsApp button is enough" },
];

/** A made-up receipt, built here with the same code the server uses. It has no signature, because only the server can sign. */
export async function exampleReceipt(now = Date.now()): Promise<Receipt> {
  const steps: Omit<Added, "at">[] = [
    { who: "owner", kind: "project-created", data: POINTS },
    { who: "owner", kind: "questions-sent", data: "How should customers order?" },
    { who: "client", kind: "answer-given", data: "A WhatsApp button is enough" },
    { who: "owner", kind: "answer-accepted", data: "A WhatsApp button is enough" },
    { who: "client", kind: "signed", data: signedData(TITLE, POINTS) },
  ];
  let chain: Entry[] = [];
  for (const [index, step] of steps.entries()) chain = await append(chain, { ...step, at: now - (steps.length - index) * 3_600_000 });
  return makeReceipt(TITLE, POINTS, chain);
}

/** What someone might try later: one extra promise slipped into a signed point. */
export const tampered = (receipt: Receipt): Receipt => ({
  ...receipt,
  points: receipt.points.map((point, index) => index ? point : { ...point, title: "40 page website" }),
});
