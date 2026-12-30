import { describe, expect, it } from "vitest";
import { findRisks, type RiskKind } from "./risks";

const MUST_TRIGGER: readonly [string, RiskKind, string][] = [
  // Pay after launch (English + Hinglish)
  ["Build our 5-page website. We will pay once it is launched.", "pay-after-launch", "pay once it is launched"],
  ["We do not pay upfront, full payment after launch.", "pay-after-launch", "full payment after launch"],
  ["Site bana do, launch ke baad payment kar denge.", "pay-after-launch", "launch ke baad payment"],
  ["Pehle kaam dikhao phir paise denge.", "pay-after-launch", "Pehle kaam dikhao phir paise"],

  // Free sample first (English + Hinglish)
  ["Can you send a free sample homepage before we decide?", "free-sample", "free sample"],
  ["Please make one logo for free so we can check your style.", "free-sample", "make one logo for free"],
  ["Pehle ek free sample dikhao, accha laga toh aage baat karenge.", "free-sample", "Pehle ek free sample dikhao"],
  ["Free me ek design bhej do please.", "free-sample", "Free me ek design"],

  // Unlimited changes (English + Hinglish)
  ["We need a brand kit with unlimited revisions included.", "unlimited-changes", "unlimited revisions"],
  ["We expect changes until we are 100% happy with the site.", "unlimited-changes", "changes until we are 100% happy"],
  ["Jab tak pasand na aaye changes karne honge.", "unlimited-changes", "Jab tak pasand na aaye changes"],

  // Small changes later (English + Hinglish)
  ["Also we might ask for small changes later after we launch.", "small-changes-later", "small changes later"],
  ["Just include minor tweaks whenever we need them.", "small-changes-later", "minor tweaks whenever we need"],
  ["Baad mein chote mote changes kar dena please.", "small-changes-later", "Baad mein chote mote changes"],

  // Exposure instead of pay (English + Hinglish)
  ["No budget right now, but this will give you great exposure for your portfolio.", "exposure-not-pay", "No budget right now, but this will give you great exposure"],
  ["We can offer exposure instead of pay for this launch video.", "exposure-not-pay", "exposure instead of pay"],
  ["Abhi budget nahi hai par aage bahut kaam milega aapko.", "exposure-not-pay", "Abhi budget nahi hai par aage bahut kaam"],

  // Source files (English + Hinglish)
  ["At the end, please share all editable source files and Figma files.", "source-files", "share all editable source files"],
  ["We need all raw footage from the shoot too.", "source-files", "all raw footage"],
  ["Final delivery me saari source files chahiye.", "source-files", "saari source files chahiye"],

  // Very short deadline (English + Hinglish)
  ["We need the full landing page ready by tomorrow morning.", "short-deadline", "ready by tomorrow morning"],
  ["Please deliver the 3-minute edit within 24 hours.", "short-deadline", "within 24 hours"],
  ["Logo aur banner aaj raat tak chahiye.", "short-deadline", "aaj raat tak chahiye"],
  ["Kal subah tak ready chahiye website.", "short-deadline", "Kal subah tak ready chahiye"],
];

const MUST_NOT_TRIGGER: readonly string[] = [
  "",
  "   ",
  "We need a 5-page website for our bakery with a contact form and menu. Budget is 40,000 INR and we want to launch in 3 weeks.",
  "50% advance today and the remaining 50% after launch.",
  "Half upfront to start, balance after launch.",
  "We are happy to pay for a paid sample task before the main project.",
  "Please add a free trial button and a free shipping banner on the homepage.",
  "Include 2 rounds of revisions in the quote.",
  "We do not need unlimited revisions, two rounds are fine.",
  "Any small changes later can be billed separately on an hourly rate.",
  "We are a small business looking for a clean website redesign.",
  "Love your work! Could you share your portfolio link and your rate?",
  "I will send you our raw photos and logo files once we start.",
  "We will share our brand files and copy in Google Drive.",
  "Can we have a quick call tomorrow morning to discuss the brief?",
  "Please send your quote by tonight if possible.",
  "We can start tomorrow and aim to launch next month.",
  "Kal subah call par baat kar lete hain, launch next month hai.",
  "We will pay 50% advance now and baaki launch ke baad.",
  "We have a budget of 60,000 INR for the mobile app redesign.",
  "Please send final PNG and SVG exports for the logo.",
  "Let us know your estimate by tomorrow morning so we can approve it.",
  "Any extra pages later will be on a separate quote.",
  "Here are our raw product photos for the catalog.",
];

describe("findRisks", () => {
  it.each(MUST_TRIGGER)("flags %s (%s)", (message, expectedKind, expectedFragment) => {
    const risks = findRisks(message);
    const match = risks.find((r) => r.kind === expectedKind);
    expect(match, `Expected ${expectedKind} in: ${message}`).toBeDefined();
    expect(message.slice(match!.start, match!.end)).toBe(match!.quote);
    expect(match!.quote.toLowerCase()).toContain(expectedFragment.toLowerCase());
    expect(match!.question.length).toBeGreaterThan(10);
    expect(match!.question).not.toMatch(/[—–]/);
    expect(match!.label).not.toMatch(/[—–]/);
  });

  it.each(MUST_NOT_TRIGGER)("does not trigger on safe message: %j", (message) => {
    expect(findRisks(message)).toEqual([]);
  });

  it("orders multiple risks by where they appear in the message and deduplicates by kind", () => {
    const message = "Need a free sample first, unlimited revisions, and final delivery by tonight. Also send a free mockup.";
    const risks = findRisks(message);
    expect(risks.map((r) => r.kind)).toEqual(["free-sample", "unlimited-changes", "short-deadline"]);
    expect(risks[0]!.start).toBeLessThan(risks[1]!.start);
    expect(risks[1]!.start).toBeLessThan(risks[2]!.start);
    for (const risk of risks) {
      expect(message.slice(risk.start, risk.end)).toBe(risk.quote);
    }
  });
});
