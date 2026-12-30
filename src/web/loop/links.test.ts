import { expect, it } from "vitest";
import { dropLink, keepLink, linkFor, markOf, readLinks } from "./links";

function memory() {
  const kept = new Map<string, string>();
  return { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value) };
}

it("one client's link never opens for another client's message", () => {
  const store = memory();
  keepLink(store, { id: "a", ownerKey: "ka", message: markOf("Need a website") });
  keepLink(store, { id: "b", ownerKey: "kb", message: markOf("Need a logo") });
  expect(linkFor(readLinks(store), "Need a website")?.id).toBe("a");
  expect(linkFor(readLinks(store), "Need a logo")?.id).toBe("b");
  expect(linkFor(readLinks(store), "Need a website and an app")).toBeNull();
  expect(linkFor(readLinks(store), "Need a website\n\nBudget is 20,000")?.id).toBe("a");
  dropLink(store, "a");
  expect(linkFor(readLinks(store), "Need a website")).toBeNull();
});
