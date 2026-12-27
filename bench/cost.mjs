import "./runtime.mjs";
import { readFileSync } from "node:fs";
import { integer } from "./runtime.mjs";
const [{ buildPrompt }, { mask }] = await Promise.all([
  import("../src/extract/prompt.ts"), import("../src/privacy/mask.ts"),
]);

const [pricePath, lengths = "200,1000,3000,6000", perUser = "30", output = "300"] = process.argv.slice(2);
const prices = JSON.parse(readFileSync(pricePath ?? new URL("./prices.json", import.meta.url), "utf8"));
const monthly = integer(perUser, "monthly messages per user", 1);
const outputTokens = integer(output, "output tokens", 0);
const inputLengths = lengths.split(",").map((length) => integer(length, "message length", 1, 6000));
const { currency, inputPerMillionTokens: inputPrice, outputPerMillionTokens: outputPrice } = prices;
for (const price of [inputPrice, outputPrice]) {
  if (price !== null && (!Number.isFinite(price) || price < 0)) throw new Error("Prices must be nonnegative numbers or null");
}
if (typeof currency !== "string" || !currency.trim()) throw new Error("Expected a currency label");
const phrase = "Need a one-page site and WhatsApp orders. We'll send the photos. ";
const format = (value) => value === null ? "n/a" : value.toFixed(8);

console.log(`${currency}. Estimate: 1 input token per 4 UTF-16 code units of system + user prompt text, rounded up. Schema, request framing, retries and thinking tokens are excluded.`);
console.log(`Assumes ${outputTokens} output tokens per message and ${monthly} messages per user per month. Arguments: [prices.json] [lengths CSV] [monthly messages/user] [output tokens].`);
if (prices.note) console.log(prices.note);
console.table(inputLengths.map((length) => {
  const message = phrase.repeat(Math.ceil(length / phrase.length)).slice(0, length);
  const { system, user } = buildPrompt(mask(message).text);
  const chars = system.length + user.length;
  const inputTokens = Math.ceil(chars / 4);
  const cost = inputPrice === null || outputPrice === null ? null : (inputTokens * inputPrice + outputTokens * outputPrice) / 1_000_000;
  const scaled = (count) => format(cost === null ? null : cost * count);
  return { length, systemChars: system.length, userChars: user.length, promptChars: chars, inputTokens, outputTokens,
    perMessage: scaled(1), per1000: scaled(1000), month100Users: scaled(100 * monthly),
    month1000Users: scaled(1000 * monthly), month10000Users: scaled(10000 * monthly) };
}));
