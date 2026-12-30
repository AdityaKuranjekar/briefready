import { expect, test } from "vitest";
import { noteFor } from "./Changes";

test("the note lists what changed, leaves out what did not, and leaves hours and rate blank", () => {
  const note = noteFor([
    { change: "added", type: "pages", title: "Gallery page", now: "Add a gallery page" },
    { change: "changed", type: "deadline", title: "Date", was: "by 5 May", now: "by 9 May" },
    { change: "dropped", type: "pages", title: "Blog page", was: "a blog page", now: "Drop the blog page" },
    { change: "unchanged", type: "budget", title: "Budget", was: "Rs 500", now: "Rs 500" },
  ]);
  expect(note).toContain('- Gallery page: "Add a gallery page"');
  expect(note).toContain('- Date: was "by 5 May", now "by 9 May"');
  expect(note).toContain('- Blog page: was "a blog page", now "Drop the blog page"');
  expect(note).not.toContain("Rs 500");
  expect(note).toContain("Extra hours: ____");
});
