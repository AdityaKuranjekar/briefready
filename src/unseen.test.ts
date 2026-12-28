import { describe, expect, it } from "vitest";
import { buildBrief } from "./engine/buildBrief";
import { extractWithRules } from "./extract/rules";

const read = (message: string) => buildBrief(message, extractWithRules(message));
const item = (message: string, type: string) => read(message).items.find((entry) => entry.type === type);

/** Bugs the 25 unseen messages showed. Each is pinned here in other words. */
describe("found by the unseen messages", () => {
  it.each(["My cousin's shop got online booking.", "My uncle's salon added online booking."])("is not their request: %s", (message) => {
    expect(item(message, "booking")?.evidence ?? []).toEqual([]);
  });
  it("does not read a calm timing as a refusal of the work", () => {
    expect(item("No rush at all on the landing page.", "pages")?.evidence.length).toBeGreaterThan(0);
  });
  it.each([
    ["Students book classes on the app. We'll confirm each booking ourselves.", "booking", "booking.how"],
    ["I need 4 blog articles about tea, 500 words each. I will check the facts myself.", "writing", "writing.reviewer"],
    ["I need 4 blog articles about tea, 500 words each.", "writing", "writing.length"],
    ["Need product photos of 30 candles. Shoot at our studio.", "photo", "photo.count"],
  ])("takes the answer in %s", (message, type, decision) => {
    expect(item(message, type)?.openDecisions).not.toContain(decision);
  });
  it.each(["We'll confirm the booking system later.", "I will check and let you know about the articles."])("still holds back %s", (message) => {
    expect(read(message).items.filter(({ place, evidence }) => place === "clear" && evidence.length)).toEqual([]);
  });
  it("keeps a style word such as classy", () => {
    expect(item("Need 12 Instagram posts. Keep it classy.", "style")?.label).toBe("unclear");
  });
});
