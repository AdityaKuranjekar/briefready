import { describe, expect, it } from "vitest";
import { buildBrief, suggestDecision } from "./engine/buildBrief";
import { extractWithRules } from "./extract/rules";
import { mask } from "./privacy/mask";
import { briefText, checklistText, replyText } from "./reply";

const read = (message: string) => buildBrief(message, extractWithRules(message));
const of = (message: string, type: string) => read(message).items.filter((item) => item.type === type);

describe("a Hinglish message with a date, a budget and a page count", () => {
  const message = "Bhai website chahiye apni coaching ke liye, 4 page ka. Logo hum denge. Diwali se pehle, budget 8 hazaar";

  it("keeps all three and the logo they will send", () => {
    expect(of(message, "deadline")).toMatchObject([{ openDecisions: ["deadline.date"], evidence: [{ quote: "Diwali se pehle" }] }]);
    expect(of(message, "budget")).toMatchObject([{ place: "clear", evidence: [{ quote: "budget 8 hazaar" }] }]);
    expect(of(message, "logo")).toEqual([]);
    expect(briefText(read(message))).toContain("4 pages");
    expect(checklistText(read(message))).toContain("From the client\n- Logo");
  });

  it("asks only for what is still unknown", () => {
    const asks = read(message).questions.map(({ ask }) => ask);
    expect(asks).toContain("Aapne 4 pages likha hai. Unmein kya kya chahiye?");
    expect(asks).toContain("Aapne “Diwali se pehle” likha hai. Exact date kya hai?");
    expect(asks.join(" ")).not.toMatch(/budget|logo/iu);
  });

  it("never splices raw fragments into the summary", () => {
    const [hello] = replyText(read(message)).split("\n");
    expect(hello).toBe("Thanks for your message! Toh aapko apni coaching ke liye website chahiye, aur logo aap bhejenge.");
  });

  it("only thanks them when no clean sentence can be built", () => {
    expect(replyText(read("Arre wo jo kal bola tha na website chahiye hai jaldi se kar do yaar bhai")).split("\n")[0]).toBe("Thanks for your message!");
  });
});

describe("named pages and a refusal", () => {
  const message = "For our bakery: home page, menu page, contact form, no online payment.";

  it("confirms the pages by name and does not ask for them again", () => {
    expect(of(message, "pages")).toMatchObject([{ place: "clear" }]);
    expect(read(message).questions.map(({ id }) => id)).not.toContain("pages.list");
    expect(checklistText(read(message))).toContain("[ ] Home page\n[ ] Menu page\n[ ] Contact form");
    expect(replyText(read(message))).toContain("home and menu pages");
  });

  it("puts what they refused out of scope, with their words", () => {
    expect(briefText(read(message))).toContain("Out of scope\n- “no online payment”");
    expect(checklistText(read(message))).toContain("Out of scope\n- “no online payment”");
    expect(replyText(read(message))).not.toContain("payment");
  });

  it.each(["No online payments. Actually, add online payments.", "We don't have a logo yet, please design one.", "No idea about payments."])("does not rule out %s", (text) => {
    expect(briefText(read(text))).not.toContain("Out of scope");
  });
});

describe("the freelancer's guess about a date or an amount", () => {
  const brief = read("Need a website.");

  it.each([["deadline.date", "ready this week"], ["budget.range", "around 8000"], ["pages.list", "done by 5 March"]])("is never written into the reply: %s", (id, guess) => {
    const reply = replyText(suggestDecision(brief, id, guess));
    expect(reply).not.toContain("My suggestion");
    expect(reply).not.toContain(guess);
    expect(reply).toBe(replyText(brief));
  });
});

describe("street addresses", () => {
  it.each(["14 MG Road, Pune 411001", "14, M.G. Road, Pune - 411001", "22 Station Road, Nashik", "H.No. 12, Gandhi Nagar, Jaipur", "45/2 Linking Marg, Bandra West, Mumbai", "Sector 21, Noida 201301", "Sector 62, Noida"])("hides %s", (address) => {
    const hidden = mask("Come to " + address + ". We need a website.").text;
    for (const part of ["Road", "Nagar", "Marg", "Sector", "411001", "201301"]) expect(hidden).not.toContain(part);
    expect(hidden).toContain("We need a website.");
  });

  it.each(["We need 4 pages by 24 December.", "2 rounds of changes on the road map", "Phase 2 comes later", "Budget 8000 for 3 posts", "Our 10 Years Celebration", "Sharma Sweets wants 5 reels"])("leaves %s alone", (text) => {
    expect(mask(text).text).toBe(text);
  });
});
