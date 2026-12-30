import { describe, expect, it } from "vitest";
import { extractWithRules } from "../extract/rules";
import { buildBrief } from "./buildBrief";

const vague = (message: string) => buildBrief(message, extractWithRules(message)).items.flatMap((item) => item.vagueWords.map(({ quote }) => quote));

describe("ordinary words that are not wishes", () => {
  it.each([
    "Good morning! We need a logo for our bakery. Budget is 5000 rupees.",
    "Hi, great to meet you. We need a 5 page website by 10 January 2027.",
    "Sounds good, thanks! Please make 3 reels of 30 seconds each.",
    "Cool, that would be great. We need 10 product photos.",
    "Hope you are having a nice day. We need a logo.",
    "Our shop is called Fresh & Simple. We need a menu design.",
    "We run a luxury hotel. We need a website with 6 pages.",
    "We sell premium tea. We need 12 product photos on white background.",
    "My friend had a bad experience with someone. We need a logo.",
    "Is it possible to do this? Maybe you can call me. We need an app for booking.",
    "We already have some photos. We need a brochure of 8 pages.",
    "Warm regards, Asha. We need a poster in A3.",
    "We are a creative agency in Pune. We need 4 articles of 800 words.",
    "Kuch din pehle baat hui thi. Humein logo chahiye.",
  ])("flags nothing in: %s", (message) => expect(vague(message)).toEqual([]));

  it("still flags the same words when the client asks for them", () => {
    expect(vague("We need a modern logo, something simple.")).toEqual(expect.arrayContaining(["modern", "simple"]));
    expect(vague("Hi, we sell shoes and need a premium looking website.")).toEqual(["premium"]);
  });
});
