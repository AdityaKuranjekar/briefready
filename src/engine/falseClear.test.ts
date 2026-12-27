import { describe, expect, test } from "vitest";
import { buildBrief } from "./buildBrief";
import type { ExtractedPoint, ItemType } from "./types";

const point = (type: ItemType, quote: string, decisionId: string, answer = quote): ExtractedPoint =>
  ({ type, title: quote, quote, settles: [{ decisionId, quote: answer }] });
const order = (quote = "orders on WhatsApp") => point("ordering", quote, "ordering.how");

/** Each of these once came out Clear, or could. A wrong Clear is the failure that matters most. */
describe("never clear", () => {
  test.each<[string, string, ExtractedPoint[]]>([
    ["refused in the next sentence", "Orders on WhatsApp? No, we don't want that.", [order("Orders on WhatsApp")]],
    ["refused in the next clause", "orders on WhatsApp, no thanks", [order()]],
    ["refused in Hinglish", "orders on WhatsApp nahi chahiye", [order()]],
    ["dropped later", "We want orders on WhatsApp. Also a blog. Actually scrap WhatsApp.", [order()]],
    ["forgotten later", "We want orders on WhatsApp. Hmm, forget the WhatsApp thing.", [order()]],
    ["second thoughts", "We want orders on WhatsApp. On second thought, a normal cart is better.", [order()]],
    ["a number replaced without its name", "Budget 5000. Actually 8000 max.", [point("budget", "Budget 5000", "budget.range")]],
    ["a relative's shop", "My cousin's shop has a cart and orders on WhatsApp.", [order()]],
    ["a plan they are only thinking about", "We're thinking 6 posts a week on Instagram.", [point("social", "6 posts a week on Instagram", "social.count")]],
    ["a promise to decide later", "Orders on WhatsApp, or a form. I'll confirm.", [order("Orders on WhatsApp, or a form. I'll confirm.")]],
    ["a promise to decide later in Hinglish", "Orders on WhatsApp ya form, main bataunga.", [order("Orders on WhatsApp ya form, main bataunga")]],
    ["the other option after a comma", "Orders on WhatsApp, or a form.", [order("Orders on WhatsApp")]],
    ["a next sentence that reopens it", "Orders on WhatsApp. I'll confirm.", [order("Orders on WhatsApp")]],
    ["a next sentence with another option", "Orders on WhatsApp. Or maybe a form.", [order("Orders on WhatsApp")]],
    ["a dislike", "Orders on WhatsApp would be a headache for us.", [order("Orders on WhatsApp")]],
    ["someone else's broken promise", "Our last developer promised delivery by 1 March and vanished.", [point("deadline", "by 1 March", "deadline.date")]],
    ["only a question", "Should we take orders on WhatsApp?", [order()]],
    ["left to the builder", "orders on WhatsApp or a cart, you decide", [order()]],
    ["someone else's shop", "My friend has orders on WhatsApp.", [order()]],
    ["the old way", "Earlier we had orders on WhatsApp.", [order()]],
    ["a list under one no", "We don't need a blog, shop, orders on WhatsApp", [order()]],
    ["an unrelated answer", "We run a small bakery and want online orders.", [point("ordering", "online orders", "ordering.how", "small bakery")]],
    ["an unknown kind of work", "We want a loyalty scheme.", [point("other", "loyalty scheme", "other.done")]],
    ["an app with no features named", "We need an Android app.", [point("app", "Android app", "app.platform")]],
    ["a doubt in a second mention", "We want orders on WhatsApp. Maybe orders through a cart.", [order(), order("orders through a cart")]],
    ["two different dates", "Need it by 10 January. It must be live by 20 February.", [point("deadline", "by 10 January", "deadline.date"), point("deadline", "by 20 February", "deadline.date")]],
  ])("%s", (_name, source, points) => {
    expect(buildBrief(source, points).items.filter(({ place }) => place === "clear")).toEqual([]);
  });
});

describe("still clear", () => {
  test.each<[string, string, ExtractedPoint[]]>([
    ["a plain request", "We want orders on WhatsApp.", [order()]],
    ["a polite question", "Can you add orders on WhatsApp?", [order()]],
    ["a no about something else", "Home and menu page, no blog", [point("pages", "Home and menu page", "pages.list")]],
    ["a no before a clear want", "No blog, but we want orders on WhatsApp", [order()]],
    ["the same date twice", "Need it by 10 January. So 10 January is the date.", [point("deadline", "by 10 January", "deadline.date"), point("deadline", "10 January is", "deadline.date", "10 January")]],
  ])("%s", (_name, source, points) => {
    const brief = buildBrief(source, points);
    expect(brief.items.filter(({ evidence }) => evidence.length).every(({ place }) => place === "clear")).toBe(true);
    expect(brief.rejected).toEqual([]);
  });
});

test("a contradiction shows both quotes and asks", () => {
  const brief = buildBrief("Budget is 20000. Budget is 50000.", [point("budget", "Budget is 20000", "budget.range"), point("budget", "Budget is 50000", "budget.range")]);
  const budgets = brief.items.filter(({ type }) => type === "budget");
  expect(budgets.map(({ label }) => label)).toEqual(["unclear", "unclear"]);
  expect(budgets[0]!.reason).toContain("20000");
  expect(budgets[0]!.reason).toContain("50000");
  expect([...brief.questions, ...brief.laterQuestions].map(({ id }) => id)).toContain("budget.range");
});

test("a passing mention joins the detailed one", () => {
  const brief = buildBrief("Need a website. Home and menu page.", [{ type: "pages", title: "website", quote: "a website", settles: [] }, point("pages", "Home and menu page", "pages.list")]);
  expect(brief.items.filter(({ type }) => type === "pages").map(({ title, place }) => [title, place])).toEqual([["Home and menu page", "clear"]]);
});
