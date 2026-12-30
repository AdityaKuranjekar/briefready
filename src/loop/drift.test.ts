import { expect, it } from "vitest";
import { changeNote, drift } from "./drift";
import type { SharedPoint } from "./types";

const agreed: SharedPoint[] = [
  { id: "p1", title: "Website pages", status: "confirmed", quote: "3 pages: home, about, contact" },
  { id: "p2", title: "Online payments", status: "confirmed", quote: "UPI payment on the site" },
  { id: "p3", title: "Contact form", status: "confirmed", quote: "a contact form" },
];

it("sorts later points into added, changed, removed and unclear, with quotes", () => {
  const result = drift(agreed, [
    { title: "Website pages", quote: "make it 6 pages" },
    { title: "Online payments", quote: "drop the online payments" },
    { title: "Contact form", quote: "a contact form" },
    { title: "Photo gallery", quote: "also add a photo gallery" },
    { title: "Blog", quote: "maybe a blog" },
  ]);
  expect(result.changed).toEqual([{ title: "Website pages", before: "3 pages: home, about, contact", after: "make it 6 pages" }]);
  expect(result.removed).toEqual([{ title: "Online payments", before: "UPI payment on the site", after: "drop the online payments" }]);
  expect(result.added).toEqual([{ title: "Photo gallery", after: "also add a photo gallery" }]);
  expect(result.unclear).toEqual([{ title: "Blog", after: "maybe a blog" }]);
});

it("never treats silence as removal", () => {
  expect(drift(agreed, [])).toEqual({ added: [], changed: [], removed: [], unclear: [] });
});

it("writes a note without its own price or date", () => {
  const note = changeNote(drift(agreed, [{ title: "Photo gallery", quote: "add a gallery" }]));
  expect(note).toContain('Photo gallery: "add a gallery"');
  expect(note).toContain("Extra hours: ____");
  expect(note).toContain("Rate per hour: ____");
  expect(note).not.toMatch(/[₹$]|\d/);
});

it("uses only the hours and rate the owner typed", () => {
  const note = changeNote(drift(agreed, [{ title: "Gallery", quote: "add it" }]), { hours: 4, rate: 500 });
  expect(note).toContain("Extra hours: 4");
  expect(note).toContain("Rate per hour: 500");
  expect(note).toContain("Total: 2000");
});
