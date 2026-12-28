import { describe, expect, it } from "vitest";
import { buildBrief } from "./engine/buildBrief";
import { extractWithRules } from "./extract/rules";
import { replyText } from "./reply";

/** Each message comes from a review that tried to make the reply promise something it should not. */
const reply = (message: string) => replyText(buildBrief(message, extractWithRules(message)));
/** What the reply takes on: everything it states. The numbered questions only ask. */
const promised = (message: string) => reply(message).split("\n").filter((line) => !/^\d+\. /u.test(line)).join("\n");
const deliveryDate = /\bready (?:by|before|within|on|in|after)\b|\bneed it ready\b|confirm the date/iu;

describe("the reply never takes on work the client keeps, refuses or postpones", () => {
  it.each([
    ["I will do the order form myself, you do the pages.", /form/i],
    ["I'll set up payments with Razorpay myself.", /razorpay|payment/i],
    ["We'll make 3 reels of 30 seconds each ourselves.", /reel/i],
    ["Instagram posts we will do ourselves. Need a website with home and contact pages.", /post|instagram/i],
    ["I will send the advance payment by UPI today.", /upi|payment/i],
    ["Need home and contact pages. Online payment later, not in this version.", /payment/i],
    ["My current site has order form. It is useless, remove it.", /form/i],
    ["Payment by UPI is something we tried and hated.", /upi/i],
    ["Only if it is under 5000, add online payment.", /payment/i],
    ["Orders on WhatsApp, if budget allows.", /whatsapp/i],
    ["Hum khud order form bana lenge.", /form/i],
  ])("%s", (message, banned) => expect(promised(message)).not.toMatch(banned));

  it.each([
    "Website by 10 January, or else by 15 January.",
    "We need to make a payment to you by 10 January.",
  ])("does not turn this into a delivery date: %s", (message) => expect(reply(message)).not.toMatch(deliveryDate));

  it("does not ask for a date it has just repeated", () => {
    const text = reply("Need the website within 2 days.");
    expect(text).toMatch(deliveryDate);
    expect(text).toContain("ready within 2 days.");
    expect(text).not.toContain("What date do you need it by?");
  });

  it.each(["We already have an app, we just need a website.", "Forget the app. Need a website."])("does not ask about an app nobody wants: %s", (message) => {
    expect(reply(message)).not.toMatch(/Android|in the app/);
  });

  it.each([
    ["Need an order form.", /order form/i], ["Please add online payment by UPI.", /payment/i], ["Need 3 reels of 30 seconds each.", /reel/i],
    ["We run the shop ourselves. Need home, menu and contact page.", /home/i],
  ])("still lists what was clearly asked: %s", (message, wanted) => expect(promised(message)).toMatch(wanted));
});
