/**
 * The record of a project as a hash chain, and the receipt made at sign-off. See docs/LEDGER.md.
 * Web Crypto only, so the Worker and the browser get the same answers. The chain holds hashes and kinds, never text.
 */
import type { Agreed, SharedPoint } from "./types";

const KINDS = [
  "project-created", "version-published", "rules-changed", "client-email-set", "email-drafted", "email-rejected",
  "questions-sent", "reminder-sent", "signoff-sent", "answer-given", "comment-added", "answer-accepted",
  "answer-kept-open", "stopped", "signed",
] as const;
export type EntryKind = (typeof KINDS)[number];

export interface Entry {
  seq: number;
  at: number;
  who: "owner" | "client";
  kind: EntryKind;
  /** SHA-256 of what happened. The thing itself is not kept here. */
  content: string;
  /** The hash of the entry before. 64 zeros for the first. */
  prev: string;
  /** SHA-256 of the six fields above, in that order. */
  hash: string;
}

export interface Receipt {
  format: "briefready-receipt-1";
  title: string;
  /** The confirmed points, as the client saw them. */
  points: SharedPoint[];
  /** The client's answers that the owner accepted. */
  agreed: Agreed[];
  chain: Entry[];
  head: string;
  /** ECDSA P-256 over the format, title, points, answers and head. Null when the server had no key. */
  signature: string | null;
}

export type Added = Pick<Entry, "at" | "who" | "kind"> & { data: unknown };

const START = "0".repeat(64);
const encoder = new TextEncoder();
const ECDSA = { name: "ECDSA", namedCurve: "P-256" } as const;
const SIGNING = { name: "ECDSA", hash: "SHA-256" } as const;

async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

const entryHash = ({ seq, at, who, kind, content, prev }: Omit<Entry, "hash">) =>
  sha256(JSON.stringify([seq, at, who, kind, content, prev]));

const pointList = (points: SharedPoint[]) => points.map(({ id, title, status, quote }) => [id, title, status, quote ?? null]);

const answerList = (agreed: Agreed[]) => agreed.map(({ ask, answer }) => [ask, answer]);

/** What the "signed" entry commits to, so the words in a receipt can be checked even without a signature. */
export const signedData = (title: string, points: SharedPoint[], agreed: Agreed[] = []) => [title, pointList(points), answerList(agreed)];

export async function append(chain: Entry[], { at, who, kind, data }: Added): Promise<Entry[]> {
  const body = {
    seq: chain.length + 1, at, who, kind,
    content: await sha256(JSON.stringify(data ?? null)), prev: chain.at(-1)?.hash ?? START,
  };
  return [...chain, { ...body, hash: await entryHash(body) }];
}

const signedBytes = ({ format, title, points, agreed, head }: Omit<Receipt, "signature" | "chain">) =>
  encoder.encode(JSON.stringify([format, title, pointList(points), answerList(agreed), head]));

const toBase64 = (bytes: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(bytes)));
const fromBase64 = (text: string) => Uint8Array.from(atob(text), (letter) => letter.charCodeAt(0));

/** The public half of the private key, or null when there is no usable key. */
export async function publicKeyOf(privateKey: string | undefined): Promise<JsonWebKey | null> {
  try {
    const { kty, crv, x, y, d } = JSON.parse(privateKey ?? "") as JsonWebKey;
    if (!d) return null;
    await crypto.subtle.importKey("jwk", { kty, crv, x, y, d }, ECDSA, false, ["sign"]);
    return { kty, crv, x, y };
  } catch {
    return null;
  }
}

/** A missing or broken key gives an unsigned receipt. It never stops a sign-off. */
export async function makeReceipt(title: string, points: SharedPoint[], chain: Entry[], privateKey?: string, agreed: Agreed[] = []): Promise<Receipt> {
  const body = {
    format: "briefready-receipt-1" as const, title, points: points.filter((point) => point.status === "confirmed"), agreed,
    head: chain.at(-1)?.hash ?? START,
  };
  let signature: string | null = null;
  if (await publicKeyOf(privateKey)) {
    const { kty, crv, x, y, d } = JSON.parse(privateKey!) as JsonWebKey;
    const key = await crypto.subtle.importKey("jwk", { kty, crv, x, y, d }, ECDSA, false, ["sign"]);
    signature = toBase64(await crypto.subtle.sign(SIGNING, key, signedBytes(body)));
  }
  return { ...body, chain, signature };
}

export type SignatureState = "ours" | "not-ours" | "unsigned" | "unchecked";
export interface Checked {
  /** Empty when everything is intact. */
  problems: string[];
  signature: SignatureState;
  receipt?: Receipt;
}

type Fields = Record<string, (value: unknown) => boolean>;
const text = (value: unknown) => typeof value === "string";
const whole = (value: unknown) => Number.isSafeInteger(value);
/** Exactly these fields and no others, so nothing can be slipped in beside the hashed ones. */
const shaped = (value: unknown, fields: Fields, optional: string[] = []): boolean =>
  !!value && typeof value === "object" && !Array.isArray(value) &&
  Object.keys(value).every((key) => Object.hasOwn(fields, key)) &&
  Object.entries(fields).every(([key, ok]) =>
    Object.hasOwn(value, key) ? ok((value as Record<string, unknown>)[key]) : optional.includes(key));
const listOf = (fields: Fields, optional?: string[]) => (value: unknown) =>
  Array.isArray(value) && value.length <= 5_000 && value.every((item) => shaped(item, fields, optional));

const RECEIPT: Fields = {
  format: (value) => value === "briefready-receipt-1",
  title: text,
  points: listOf({ id: text, title: text, status: text, quote: text }, ["quote"]),
  agreed: listOf({ ask: text, answer: text }),
  chain: listOf({ seq: whole, at: whole, who: text, kind: text, content: text, prev: text, hash: text }),
  head: text,
  signature: (value) => value === null || typeof value === "string",
};

async function chainProblems(chain: Entry[], head: string): Promise<string[]> {
  if (!chain.length) return ["The record is empty. Every entry was removed."];
  const changed: string[] = [];
  for (const [index, entry] of chain.entries()) {
    if (await entryHash(entry) !== entry.hash) changed.push(`Entry ${entry.seq} (line ${index + 1}) was changed.`);
  }
  if (changed.length) return changed;

  const numbers = chain.map((entry) => entry.seq);
  const extra = numbers.filter((seq, index) => numbers.indexOf(seq) !== index);
  if (extra.length) return extra.map((seq) => `An entry was added: there are two entries numbered ${seq}.`);
  const sorted = [...chain].sort((a, b) => a.seq - b.seq);
  const missing: string[] = [];
  let expected = 1;
  for (const { seq } of sorted) {
    if (seq > expected) missing.push(seq === expected + 1 ? `Entry ${expected} was removed.` : `Entries ${expected} to ${seq - 1} were removed.`);
    expected = seq + 1;
  }
  if (missing.length) return missing;
  const moved = numbers.filter((seq, index) => seq !== index + 1);
  if (moved.length) return [`The order was changed: entries ${moved.join(", ")} are out of place.`];

  for (const [index, entry] of chain.entries()) {
    if (entry.prev !== (chain[index - 1]?.hash ?? START)) {
      return [index ? `Entry ${index} was changed or replaced: entry ${index + 1} no longer follows it.` : "Entry 1 is not the start of this record."];
    }
  }
  const end = chain.findIndex((entry) => entry.hash === head);
  if (end === -1) return ["The end of the record does not match its last hash. Entries at the end were removed or replaced."];
  if (end < chain.length - 1) return chain.slice(end + 1).map((entry) => `Entry ${entry.seq} was added after the record was closed.`);
  return [];
}

/** Checks a receipt file. Nothing leaves the device. `publicKey` is null when the site has none or could not be asked. */
export async function checkReceipt(file: string, publicKey: JsonWebKey | null): Promise<Checked> {
  let value: unknown;
  try {
    value = JSON.parse(file);
  } catch {
    value = undefined;
  }
  if (!shaped(value, RECEIPT)) {
    return { problems: ["This is not a receipt file, or something in it was added, removed or renamed."], signature: "unchecked" };
  }
  const receipt = value as Receipt;
  const problems = await chainProblems(receipt.chain, receipt.head);
  const signed = [...receipt.chain].reverse().find((entry) => entry.kind === "signed");
  if (!signed) {
    problems.push("There is no sign-off entry in the record.");
  } else if (signed.content !== await sha256(JSON.stringify(signedData(receipt.title, receipt.points, receipt.agreed)))) {
    problems.push("The title, a confirmed point or an agreed answer was changed after sign-off.");
  }
  return { problems, signature: await signatureState(receipt, publicKey), receipt };
}

async function signatureState(receipt: Receipt, publicKey: JsonWebKey | null): Promise<SignatureState> {
  if (receipt.signature === null) return "unsigned";
  if (!publicKey) return "unchecked";
  try {
    const { kty, crv, x, y } = publicKey;
    const key = await crypto.subtle.importKey("jwk", { kty, crv, x, y }, ECDSA, false, ["verify"]);
    return await crypto.subtle.verify(SIGNING, key, fromBase64(receipt.signature), signedBytes(receipt)) ? "ours" : "not-ours";
  } catch {
    return "not-ours";
  }
}
