import { answerKind } from "./answers";
import type { SharedPoint } from "./types";

/** A point read from a later message. */
export interface LaterPoint { title: string; quote?: string; status?: SharedPoint["status"] }
export interface DriftItem { title: string; before?: string; after: string }
export interface Drift { added: DriftItem[]; changed: DriftItem[]; removed: DriftItem[]; unclear: DriftItem[] }

export const cancel = /\b(?:no|drop|remove|cancel|skip|scrap|without|(?:don['’]?t|do\s+not|not)\s+(?:need|want)|not\s+needed|nahi+n?\s+chahiye|hata\s*(?:do|dijiye)|hatao|rehne\s+(?:do|dijiye))\b|नहीं चाहिए/iu;

const words = (text: string) => new Set(text.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? []);
const plain = (text: string) => [...words(text)].join(" ");

/** At least half of the two titles' words are shared. */
function sameTopic(a: string, b: string): boolean {
  const first = words(a);
  const second = words(b);
  const shared = [...first].filter((word) => second.has(word)).length;
  return shared > 0 && shared * 2 >= new Set([...first, ...second]).size;
}

/** A point the later message does not mention is left alone: silence is not removal. */
export function drift(agreed: SharedPoint[], later: LaterPoint[]): Drift {
  const result: Drift = { added: [], changed: [], removed: [], unclear: [] };
  for (const point of later) {
    const match = agreed.find((old) => sameTopic(old.title, point.title));
    const after = point.quote ?? point.title;
    const before = match && (match.quote ?? match.title);
    const item = { title: match?.title ?? point.title, ...(before ? { before } : {}), after };
    if (match && plain(before!) === plain(after)) continue;
    if (match && cancel.test(after)) result.removed.push(item);
    else if ((point.status && point.status !== "confirmed") || answerKind(after) === "open") result.unclear.push(item);
    else result[match ? "changed" : "added"].push(item);
  }
  return result;
}

const headings = { added: "Added", changed: "Changed", removed: "Removed", unclear: "Not clear yet" } as const;

/** A draft the owner edits. Hours and rate are only ever what the owner typed. */
export function changeNote(changes: Drift, typed: { hours?: number; rate?: number } = {}): string {
  const lines = ["Change note (draft)", ""];
  for (const kind of Object.keys(headings) as (keyof typeof headings)[]) {
    if (!changes[kind].length) continue;
    lines.push(`${headings[kind]}:`);
    for (const { title, before, after } of changes[kind]) {
      lines.push(`- ${title}: ${before ? `was "${before}", now ` : ""}"${after}"`);
    }
    lines.push("");
  }
  const { hours, rate } = typed;
  lines.push(`Extra hours: ${hours ?? "____"}`, `Rate per hour: ${rate ?? "____"}`);
  if (hours !== undefined && rate !== undefined) lines.push(`Total: ${Math.round(hours * rate * 100) / 100}`);
  lines.push("", "Please reply to agree before I start this work.");
  return lines.join("\n");
}
