/** The client links made on this device. Each one belongs to the message it was made for. */
const STORE = "briefready.loops.v1";
const KEEP = 20;

export interface SavedLink { id: string; ownerKey: string; clientKey?: string; message?: { length: number; hash: string } }
type Store = Pick<Storage, "getItem" | "setItem"> | undefined;

export function localLinks(): Store {
  try { return localStorage; } catch { return undefined; }
}

function hash(text: string): string {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    a = Math.imul(a ^ text.charCodeAt(i), 2654435761);
    b = Math.imul(b ^ text.charCodeAt(i), 1597334677);
  }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36);
}

export const markOf = (source: string) => ({ length: source.length, hash: hash(source) });

export function readLinks(store: Store): SavedLink[] {
  try {
    const list: unknown = JSON.parse(store?.getItem(STORE) ?? "[]");
    return Array.isArray(list) ? list.filter((item): item is SavedLink => typeof item?.id === "string" && typeof item.ownerKey === "string") : [];
  } catch { return []; }
}

function write(store: Store, links: SavedLink[]): void {
  try { store?.setItem(STORE, JSON.stringify(links.slice(0, KEEP))); } catch { /* The project still works until the page closes. */ }
}
export const keepLink = (store: Store, link: SavedLink) => write(store, [link, ...readLinks(store).filter(({ id }) => id !== link.id)]);
export const dropLink = (store: Store, id: string) => write(store, readLinks(store).filter((link) => link.id !== id));

/** The link for this message, or for the message a follow-up was added to. A follow-up starts after an empty line. */
export function linkFor(links: readonly SavedLink[], source: string): SavedLink | null {
  return links.find(({ message }) => message && (message.length === source.length || source.startsWith("\n\n", message.length)) &&
    hash(source.slice(0, message.length)) === message.hash) ?? null;
}
