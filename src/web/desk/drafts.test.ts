import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { createDraftStore, DRAFTS_KEY, MAX_DRAFTS, type StorageLike } from "./drafts";
import { Drafts } from "./DraftsView";

function memoryStorage(): StorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
    removeItem: (key) => {
      data.delete(key);
    },
  };
}

describe("drafts store", () => {
  it("keeps only the last 8 briefs on this device, newest first", () => {
    const storage = memoryStorage();
    const store = createDraftStore(storage);
    for (let i = 1; i <= 10; i++) {
      store.save({ title: `Brief ${i}`, data: `message ${i}`, updatedAt: i * 1000 });
    }
    const items = store.list();
    expect(items).toHaveLength(MAX_DRAFTS);
    expect(items[0]?.title).toBe("Brief 10");
    expect(items[7]?.title).toBe("Brief 3");
  });

  it("renames a brief and deletes with undo", () => {
    const storage = memoryStorage();
    const store = createDraftStore(storage);
    const first = store.save({ title: "Bakery site", data: "a", updatedAt: 1000 }).item;
    const second = store.save({ title: "Clinic app", data: "b", updatedAt: 2000 }).item;

    const renamed = store.rename(first.id, "Corner bakery website");
    expect(renamed.find((d) => d.id === first.id)?.title).toBe("Corner bakery website");

    const deleted = store.remove(second.id);
    expect(deleted?.item.id).toBe(second.id);
    expect(store.list().map((d) => d.id)).toEqual([first.id]);

    const restored = store.undoRemove(deleted!);
    expect(restored.map((d) => d.id)).toEqual([second.id, first.id]);
  });

  it("survives blocked storage without throwing", () => {
    const blocked: StorageLike = {
      getItem: () => {
        throw new Error("SecurityError");
      },
      setItem: () => {
        throw new Error("SecurityError");
      },
      removeItem: () => {
        throw new Error("SecurityError");
      },
    };
    const store = createDraftStore(blocked);
    expect(store.list()).toEqual([]);
    const saved = store.save({ title: "Offline note", data: "hello", updatedAt: 1000 });
    expect(saved.persisted).toBe(false);
    expect(store.list()).toHaveLength(1);
    expect(store.list()[0]?.title).toBe("Offline note");
  });

  it("survives a full storage quota by trimming persisted items and keeping memory", () => {
    let limit = 260;
    const data = new Map<string, string>();
    const quotaStorage: StorageLike = {
      getItem: (key) => data.get(key) ?? null,
      setItem: (key, value) => {
        if (value.length > limit) throw new Error("QuotaExceededError");
        data.set(key, value);
      },
      removeItem: (key) => {
        data.delete(key);
      },
    };
    const store = createDraftStore(quotaStorage);
    store.save({ title: "First", data: "x".repeat(80), updatedAt: 1000 });
    store.save({ title: "Second", data: "y".repeat(80), updatedAt: 2000 });
    store.save({ title: "Third", data: "z".repeat(80), updatedAt: 3000 });

    expect(store.list()).toHaveLength(3);
    const persisted = JSON.parse(data.get(DRAFTS_KEY) ?? "[]") as { title: string }[];
    expect(persisted.length).toBeGreaterThan(0);
    expect(persisted[0]?.title).toBe("Third");

    // Even if storage accepts zero bytes, saving still does not throw.
    limit = 0;
    const tiny = store.save({ title: "Fourth", data: "w".repeat(80), updatedAt: 4000 });
    expect(tiny.persisted).toBe(false);
    expect(store.list()).toHaveLength(4);
  });
});

describe("Drafts component", () => {
  it("renders saved briefs, controls, and an undo banner when a draft was deleted", () => {
    const items = [
      { id: "1", title: "Bakery site", data: "a", updatedAt: 2000 },
      { id: "2", title: "Logo refresh", data: "b", updatedAt: 1000 },
    ];
    const html = renderToStaticMarkup(
      createElement(Drafts, {
        items,
        activeId: "1",
        deleted: { id: "3", title: "Old brochure", data: "c", updatedAt: 500 },
        onOpen: () => {},
        onRename: () => {},
        onDelete: () => {},
        onUndo: () => {},
      }),
    );
    expect(html).toContain("Bakery site");
    expect(html).toContain("Logo refresh");
    expect(html).toContain('aria-current="true"');
    expect(html).toContain("Rename");
    expect(html).toContain("Delete");
    expect(html).toContain("Old brochure");
    expect(html).toContain("Undo");
  });
});
