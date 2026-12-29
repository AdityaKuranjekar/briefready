import { describe, expect, it } from "vitest";
import { buildBrief } from "./engine/buildBrief";
import { extractWithRules } from "./extract/rules";
import { mask } from "./privacy/mask";
import { briefText, checklistText, replyText } from "./reply";
import { initialState, reducer, restoreDraft, savedDraft } from "./web/state";

const read = (message: string) => buildBrief(message, extractWithRules(message));
const confirmed = (message: string) => read(message).items.filter(({ label }) => label === "confirmed").map(({ type }) => type);

/** Each of these was found by a review of the Round 2 build, and failed before it was fixed. */
describe("bugs found in review", () => {
  it("leaves out appointments the client takes themselves", () => {
    const brief = read("We need a website. We will take and confirm appointments ourselves on the phone, so keep the site informational.");
    expect(checklistText(brief)).not.toMatch(/\[ \] .*appointment/iu);
    expect(replyText(brief)).not.toMatch(/plus .*appointment/iu);
  });
  it("still lists booking when they only confirm each one", () => {
    expect(checklistText(read("We need a website with online booking. We'll confirm each booking ourselves."))).toMatch(/\[ \] .*booking/iu);
  });
  it("does not confirm a budget they will confirm later", () => {
    expect(confirmed("Need a logo. Budget is 20000 but we will confirm all of it next week.")).not.toContain("budget");
  });
  it.each(["I doubt we'll maintain the website ourselves.", "I doubt we will update the site ourselves."])("does not settle upkeep from a doubt: %s", (words) => {
    expect(confirmed("Need a website. " + words)).not.toContain("upkeep");
  });
  it.each(["Need someone for our Instagram. We'd like someone to take it over from 1 March.", "Need 2 posts a week for LinkedIn, starting 1 February."])("does not call a start date a finish date: %s", (message) => {
    const day = /1 (?:March|February)/u.exec(message)![0];
    for (const points of [extractWithRules(message), [{ type: "deadline" as const, title: "Finish by " + day, quote: message.split(". ").at(-1)!, settles: [{ decisionId: "deadline.date", quote: day }] }]]) {
      const brief = buildBrief(message, points);
      expect(brief.items.filter(({ type, label }) => type === "deadline" && label === "confirmed")).toEqual([]);
      expect(briefText(brief)).not.toMatch(/finish/iu);
    }
  });
  it("keeps a real day when rush words disagree", () => {
    const brief = read("Need a website. No rush on the blog. We need it by Friday, the home page ASAP.");
    expect(briefText(brief)).toMatch(/by Friday”/u);
    expect(read("Need a website. No rush but ASAP please.").items.filter(({ type }) => type === "deadline")).toHaveLength(1);
  });
  it.each([
    ["Shop 12 MG Road, Website chahiye", /Website chahiye/u],
    ["Shop 12 MG Road\nLogo chahiye", /Logo chahiye/u],
    ["We are in Sector 5, Please send a quote", /Please send a quote/u],
  ])("does not hide ordinary words after an address: %s", (message, kept) => {
    expect(mask(message).text).toMatch(kept);
  });
  it.each(["We need a website for our AC maintenance business.", "I run a property maintenance company and need a logo.", "We do lift maintenance. Need a website."])("does not take their trade for upkeep: %s", (message) => {
    expect(extractWithRules(message).filter(({ type }) => type === "upkeep")).toEqual([]);
  });
  it("does not take a trade the AI calls upkeep", () => {
    const message = "Need a website for our AC maintenance business.";
    const brief = buildBrief(message, [...extractWithRules(message), { type: "upkeep", title: "Maintenance", quote: "AC maintenance", settles: [] }]);
    expect(brief.items.filter(({ type, label }) => type === "upkeep" && label !== "missing")).toEqual([]);
  });
  it.each(["Need a website with monthly maintenance.", "Need a website. Website maintenance also.", "Who does updates after launch?"])("still hears upkeep: %s", (message) => {
    expect(extractWithRules(message).some(({ type }) => type === "upkeep")).toBe(true);
  });
  it("keeps the old work through a refresh after Back and one typed space", () => {
    const message = "Need a logo.";
    let state = reducer({ ...initialState(), draft: { ...initialState().draft, message } }, { type: "read", source: message, points: extractWithRules(message), mode: "rules" } as never);
    state = { ...state, draft: { ...state.draft, reply: "My own words", home: true } as never };
    state = reducer(state, { type: "message", value: message + " " });
    const back = reducer(restoreDraft(savedDraft(state)), { type: "undo" });
    expect(back.brief).not.toBeNull();
    expect(back.draft.reply).toBe("My own words");
  });
});
