export const MAX_DRAFTS = 8;
export const DRAFTS_KEY = "briefready.desk.drafts.v1";

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface SavedBrief {
  id: string;
  title: string;
  data: string;
  updatedAt: number;
}

export interface SaveInput {
  id?: string;
  title?: string;
  data: string;
  updatedAt?: number;
}

export interface SaveResult {
  item: SavedBrief;
  items: SavedBrief[];
  persisted: boolean;
}

export interface DeletedBrief {
  item: SavedBrief;
  index: number;
}

export interface DraftStore {
  list(): SavedBrief[];
  save(input: SaveInput): SaveResult;
  rename(id: string, title: string): SavedBrief[];
  remove(id: string): DeletedBrief | null;
  undoRemove(deleted: DeletedBrief): SavedBrief[];
}

function defaultStorage(): StorageLike | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

function cleanTitle(raw: string | undefined): string {
  const trimmed = (raw ?? "").replace(/\s+/g, " ").trim().slice(0, 120);
  return trimmed || "Untitled brief";
}

function makeId(now: number): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${now.toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function isSavedBrief(value: unknown): value is SavedBrief {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const item = value as Record<string, unknown>;
  return (
    typeof item.id === "string" &&
    item.id.length > 0 &&
    typeof item.title === "string" &&
    typeof item.data === "string" &&
    typeof item.updatedAt === "number" &&
    Number.isFinite(item.updatedAt)
  );
}

function normalize(items: SavedBrief[]): SavedBrief[] {
  const seen = new Set<string>();
  const unique: SavedBrief[] = [];
  for (const item of items) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    unique.push(item);
  }
  return unique.sort((a, b) => b.updatedAt - a.updatedAt).slice(0, MAX_DRAFTS);
}

function readFrom(storage: StorageLike | null): SavedBrief[] | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(DRAFTS_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return normalize(parsed.filter(isSavedBrief));
  } catch {
    return null;
  }
}

function writeTo(storage: StorageLike | null, items: SavedBrief[]): boolean {
  if (!storage) return false;
  if (items.length === 0) {
    try {
      storage.removeItem(DRAFTS_KEY);
      return true;
    } catch {
      return false;
    }
  }
  for (let count = items.length; count >= 1; count--) {
    try {
      storage.setItem(DRAFTS_KEY, JSON.stringify(items.slice(0, count)));
      return count === items.length;
    } catch {
      // Storage is full or blocked; retry with fewer items before falling back to memory.
    }
  }
  return false;
}

export function createDraftStore(storageOverride?: StorageLike | null): DraftStore {
  const resolve = () => (storageOverride === undefined ? defaultStorage() : storageOverride);
  let memory: SavedBrief[] = readFrom(resolve()) ?? [];
  let memoryOnly = false;

  function load(): SavedBrief[] {
    if (memoryOnly) return memory;
    const stored = readFrom(resolve());
    if (stored === null) {
      memoryOnly = true;
      return memory;
    }
    memory = stored;
    return memory;
  }

  function persist(next: SavedBrief[]): boolean {
    memory = next.slice(0, MAX_DRAFTS);
    const fullPersist = writeTo(resolve(), memory);
    memoryOnly = !fullPersist;
    return fullPersist;
  }

  return {
    list() {
      return [...load()];
    },
    save(input) {
      const current = load();
      const now = input.updatedAt ?? Date.now();
      const existing = input.id ? current.find((entry) => entry.id === input.id) : undefined;
      const item: SavedBrief = existing
        ? { ...existing, title: input.title !== undefined ? cleanTitle(input.title) : existing.title, data: input.data, updatedAt: now }
        : { id: input.id ?? makeId(now), title: cleanTitle(input.title), data: input.data, updatedAt: now };
      const next = normalize([item, ...current.filter((entry) => entry.id !== item.id)]);
      const persisted = persist(next);
      return { item, items: [...memory], persisted };
    },
    rename(id, title) {
      const trimmed = title.replace(/\s+/g, " ").trim().slice(0, 120);
      const current = load();
      if (!trimmed) return [...current];
      const next = current.map((entry) => (entry.id === id ? { ...entry, title: trimmed } : entry));
      persist(next);
      return [...memory];
    },
    remove(id) {
      const current = load();
      const index = current.findIndex((entry) => entry.id === id);
      if (index === -1) return null;
      const item = current[index]!;
      persist(current.filter((entry) => entry.id !== id));
      return { item, index };
    },
    undoRemove(deleted) {
      const current = load().filter((entry) => entry.id !== deleted.item.id);
      const at = Math.max(0, Math.min(deleted.index, current.length));
      const next = [...current.slice(0, at), deleted.item, ...current.slice(at)].slice(0, MAX_DRAFTS);
      persist(next);
      return [...memory];
    },
  };
}

const shared = createDraftStore();
export const listDrafts = () => shared.list();
export const saveDraft = (input: SaveInput) => shared.save(input);
export const renameDraft = (id: string, title: string) => shared.rename(id, title);
export const removeDraft = (id: string) => shared.remove(id);
export const undoRemoveDraft = (deleted: DeletedBrief) => shared.undoRemove(deleted);
