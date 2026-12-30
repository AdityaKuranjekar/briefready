import { expect, it } from "vitest";
import { extractWithRules } from "../extract/rules";
import { buildBrief } from "./buildBrief";

const dates = (source: string) => buildBrief(source, extractWithRules(source)).items
  .filter(({ type }) => type === "deadline").map(({ title, label }) => [title, label]);

it("shows only the new date after the client moves it", () => {
  expect(dates("Need a 4 page website by 15 January. Budget 40000.\n\nMake it 20 January")).toEqual([["Finish by 20 January", "confirmed"]]);
  expect(dates("Need a site by 15 January.\n\nMove the deadline to Jan 20.")).toEqual([["Finish by Jan 20", "confirmed"]]);
});

it("keeps the old date open when no clear new one is given", () => {
  expect(dates("Need a site by 15 January. Actually, scrap that.").map(([, label]) => label)).toEqual(["unclear"]);
});

it("does not doubt the budget when only the date moves", () => {
  const source = "Need a 4 page website by 15 January. Budget Rs 40000.\n\nMake it 20 January";
  expect(buildBrief(source, extractWithRules(source)).items.find(({ type }) => type === "budget")!.label).toBe("confirmed");
});
