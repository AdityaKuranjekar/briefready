import { expect, test } from "vitest";
import { extractWithRules } from "../extract/rules";
import { buildBrief } from "./buildBrief";
import { compareBriefs } from "./compare";

const brief = (text: string) => buildBrief(text, extractWithRules(text));
const compare = (before: string, later: string) => compareBriefs(brief(before), brief(before + "\n\n" + later));
const moved = (before: string, later: string) => compare(before, later).filter(({ change }) => change !== "unchanged")
  .map(({ change, title }) => change + " " + title);

const site = "I need a website with a home page and a blog page. Budget is Rs 20,000. I need it by 15 January.";

test("a reworded follow-up changes nothing", () => {
  expect(moved(site, "So, a blog page and a home page, INR 20000, by 15th Jan.")).toEqual([]);
});

test("added, changed and dropped, each with their words", () => {
  const rows = compare(site, "Drop the blog page. Add a gallery page. Make it 20 January.");
  expect(rows.find(({ change }) => change === "added")).toMatchObject({ title: "Gallery page", now: "Add a gallery page" });
  expect(rows.find(({ change }) => change === "dropped")).toMatchObject({ title: "Blog page", now: "Drop the blog page" });
  expect(rows.find(({ title }) => title === "Date")).toMatchObject({ change: "changed", now: "Make it 20 January" });
  expect(rows.find(({ title }) => title === "Home page")?.change).toBe("unchanged");
});

test("silence is not removal, and the old value is not a new one", () => {
  expect(moved(site, "Sounds good.")).toEqual([]);
  expect(moved(site, "The date is 20 January, not 15 January.")).toEqual(["changed Date"]);
  expect(moved(site, "Please send a contact form.")).not.toContain("added Contact page");
});
