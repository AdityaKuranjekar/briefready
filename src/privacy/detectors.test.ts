import { describe, expect, it } from "vitest";
import { entropy, gstinValid, isMoney, luhnValid, verhoeffValid } from "./detectors";
import { mask, PLACEHOLDER, summary, unmask } from "./mask";

// Made-up values. Keys are split so that secret scanners stay quiet.
const jwt = "eyJ" + "hbGciOiJIUzI1NiJ9.eyJ" + "zdWIiOiIxMjM0NTY3ODkwIn0.dBjftJeZ4CVPmB92K27uhbUJU1p1r";
const pem = "-----BEGIN RSA " + "PRIVATE KEY-----\nMIIEowIBAAKCAQEAfakefakefake\nabcdEFGH1234567890abcd==\n-----END RSA " + "PRIVATE KEY-----";

function masked(source: string) {
  const result = mask(source);
  expect(unmask(result.text, result.entries)).toBe(source);
  // The server masks what the browser sends, so masked text must pass a second time.
  expect(mask(result.text.replace(PLACEHOLDER, "[MASKED]")).entries).toEqual([]);
  return result.text;
}

describe("checksums", () => {
  it("accepts good values and rejects changed ones", () => {
    expect(luhnValid("4111111111111111")).toBe(true);
    expect(luhnValid("4111111111111112")).toBe(false);
    expect(verhoeffValid("2363")).toBe(true);
    expect(verhoeffValid("2364")).toBe(false);
    expect(gstinValid("27ABCPK1234D1Z9")).toBe(true);
    expect(gstinValid("27ABCPK1234D1Z0")).toBe(false);
    expect(entropy("aaaa")).toBe(0);
    expect(entropy("abcd")).toBe(2);
  });

  it("knows money from a number", () => {
    expect(isMoney("Rs 4111", 3, "4111")).toBe(true);
    expect(isMoney("4111 rupees", 0, "4111")).toBe(true);
    expect(isMoney("card 4111", 5, "4111")).toBe(false);
  });
});

describe("cards", () => {
  it.each([
    "4111 1111 1111 1111", "4111-1111-1111-1111", "4111111111111111", "5555555555554444",
    "3782 822463 10005", "378282246310005", "3056 930902 5904", "30569309025904",
    "4111 1111 1111 1111 110",
  ])("masks %s whole", (card) => {
    expect(masked(`Pay with card ${card} today.`)).toBe("Pay with card [CARD_1] today.");
  });

  it("keeps the CVV apart and never leaves four digits of the card", () => {
    expect(masked("Card 4111 1111 1111 1111 123")).toBe("Card [CARD_1] 123");
    expect(masked("Bank card 4111 1111 1111 1111.")).toBe("Bank card [CARD_1].");
  });

  it("masks Devanagari digits", () => {
    expect(masked("Card ४१११ ११११ ११११ ११११")).toBe("Card [CARD_1]");
  });

  it.each(["4111111111111112", "1111111111111111", "Rs 4111111111111111"])("does not call %s a card", (text) => {
    expect(mask(text).entries.filter((entry) => entry.kind === "CARD")).toEqual([]);
  });
});

describe("GSTIN", () => {
  it.each(["27ABCPK1234D1Z9", "27abcpk1234d1z9", "27 ABCPK1234D 1Z9", "27-ABCPK1234D-1Z9"])("masks %s", (value) => {
    expect(masked(`Our GSTIN is ${value} for billing.`)).toBe("Our GSTIN is [GSTIN_1] for billing.");
  });

  it("leaves a wrong check character", () => {
    expect(mask("GSTIN 27ABCPK1234D1Z0").entries).toEqual([]);
  });
});

describe("secrets", () => {
  it.each([
    ["password: Tiger@4521.", "password: [SECRET_1]."],
    ["password:Tiger@4521", "password:[SECRET_1]"],
    ["Password = sunshine", "Password = [SECRET_1]"],
    ["pwd is hunter42", "pwd is [SECRET_1]"],
    ["The password is Abc#xyz, ok?", "The password is [SECRET_1], ok?"],
    ["password - qwe123", "password - [SECRET_1]"],
    ['password: "Tiger@4521"', 'password: "[SECRET_1]"'],
    ["DB_PASSWORD=s3cretvalue", "DB_PASSWORD=[SECRET_1]"],
    ["password: rahul@123.in", "password: [SECRET_1]"],
    ["OTP is 482913", "OTP is [SECRET_1]"],
    ["OTP:482913", "OTP:[SECRET_1]"],
    ["Your OTP 4829 expires soon", "Your OTP [SECRET_1] expires soon"],
    ["OTP is 482 913", "OTP is [SECRET_1]"],
    ["482913 is your OTP", "[SECRET_1] is your OTP"],
    ["UPI PIN: 4829", "UPI PIN: [SECRET_1]"],
    ["api key: 9fK2mQ7xLp", "api key: [SECRET_1]"],
    [`key AIza${"Sy9".repeat(12)} here`, "key [SECRET_1] here"],
    [`use sk-proj-${"a1B2c3D4".repeat(5)} now`, "use [SECRET_1] now"],
    [`use ghp_${"a1B2c3".repeat(6)} now`, "use [SECRET_1] now"],
    [`use rzp_live_${"a1B2c3".repeat(3)} now`, "use [SECRET_1] now"],
    [`use AKIA${"A1B2".repeat(4)} now`, "use [SECRET_1] now"],
    [`Bearer ${jwt}`, "Bearer [SECRET_1]"],
    [`Key:\n${pem}\nThanks`, "Key:\n[SECRET_1]\nThanks"],
    ["Open example.com/cb?token=abc123XYZ789 now", "Open example.com/cb?token=[SECRET_1] now"],
    ["See https://s3.example.com/f?X-Amz-Signature=9f8e7d6c5b4a now", "See https://s3.example.com/f?X-Amz-Signature=[SECRET_1] now"],
    ["Value qT7mZ2kLp9XvB4nR8sWc3YhJ6dFgA1eU here", "Value [SECRET_1] here"],
  ])("masks %s", (source, expected) => {
    expect(masked(source)).toBe(expected);
  });

  it("masks a key block that was cut off", () => {
    expect(masked(pem.split("\n-----END")[0]!)).toBe("[SECRET_1]");
  });

  it("still masks a whole link that carries a token", () => {
    expect(masked("Go to https://a.example.com/x?token=abc123XYZ789")).toBe("Go to [URL_1]");
  });

  it("does not flag a placeholder as a new secret", () => {
    expect(mask("password: [MASKED] and ?token=[MASKED]").entries).toEqual([]);
  });
});

describe("placeholders and summary", () => {
  it("matches and counts the new kinds", () => {
    const { text, entries } = mask("Card 4111111111111111, GSTIN 27ABCPK1234D1Z9, OTP 482913.");
    expect(text.match(PLACEHOLDER)).toEqual(["[CARD_1]", "[GSTIN_1]", "[SECRET_1]"]);
    expect(summary(entries)).toEqual({ CARD: 1, GSTIN: 1, SECRET: 1 });
    expect("[EMAIL_1] [PHONE_2] [NAME_3] [OTHER_1]".match(PLACEHOLDER)).toHaveLength(3);
  });
});

describe("ordinary requests", () => {
  it.each([
    "We need a password reset page.",
    "Add a password-reset email.",
    "The password is not working on the old site.",
    "Password is required on the signup form.",
    "Password: required, minimum 8 characters.",
    "Please add a forgot password link.",
    "Login with OTP on the checkout page.",
    "OTP login for 5000 users.",
    "Send the OTP within 30 seconds.",
    "We need an API key: where do we get it?",
    "The secret is good packaging.",
    "I want 1234567890 cakes.",
    "Order of 250 boxes by 15/02/2027.",
    "Budget is Rs 45,000 to 60,000.",
    "Price range ₹20000-30000 per month.",
    "Delivery on 2027-01-15 at 10:30.",
    "Sizes 1080x1080 and 1920x1080.",
    "We sell 1200 units every month.",
    "Version 2.10.4 is live now.",
    "Our shop opened in 1998, 2004, 2015 and 2020.",
    "Barcode 8901234567890 on each pack.",
    "Invoice INV-2027-000123 is pending.",
    "See https://example.com/products/blue-cotton-kurta-for-women-2027",
    "Reference https://docs.google.com/spreadsheets/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/edit",
    "File name is Final_Brochure_Design_Version_2_For_Print.pdf",
    "Need a website with a gallery, a contact form and a map.",
    "Make the logo green and the font bigger.",
    "Can you finish it in 2 weeks?",
    "Task-management app for our risk-assessment team.",
    "Use the sk-shaped-hanger-for-large-winter-coats design.",
    "Mujhe 10 pages ki website chahiye, password wala login bhi.",
  ])("masks nothing in %s", (text) => {
    expect(mask(text)).toEqual({ text, entries: [] });
  });
});
