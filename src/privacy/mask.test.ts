import { describe, expect, it } from "vitest";
import { mask, summary, unmask } from "./mask";

function expectRoundTrip(source: string) {
  const result = mask(source);
  expect(unmask(result.text, result.entries)).toBe(source);
  return result;
}

describe("mask and unmask", () => {
  it.each([
    ["Call 98765.43210.", "Call [PHONE_1]."],
    ["Call 98-76-54-32-10.", "Call [PHONE_1]."],
    ["\u{1F4DE} Call ९८७६५ ४३२१०.", "\u{1F4DE} Call [PHONE_1]."],
    ["Aadhaar: २३४५ ६७८९ ०१२३.", "Aadhaar: [AADHAAR_1]."],
    ["Address: 42 MG Road, Pune 411 005", "Address: [ADDRESS_1]"],
  ])("masks %s and restores the exact original", (source, expected) => {
    expect(expectRoundTrip(source).text).toBe(expected);
  });

  it.each([
    "15,000", "₹1,20,000", "15/02/2027", "10.02.2027", "2-3 options", "1080x1080",
    "version 2.10.4", "5-6 pages", "98765.4321", "98-76-54-32", "411 005",
    "Pune Road budget Rs 411 005", "version 9.87.65.43.21", "₹98765.43210",
  ])("leaves the near miss %s alone", (source) => {
    expect(mask(source)).toEqual({ text: source, entries: [] });
  });

  it("handles empty string", () => {
    const result = expectRoundTrip("");
    expect(result.text).toBe("");
    expect(result.entries).toEqual([]);
  });

  it("masks email addresses and restores them", () => {
    const source = "Send the invoice to priya.sharma+billing@studio.co.in please.";
    const result = expectRoundTrip(source);
    expect(result.text).toBe("Send the invoice to [EMAIL_1] please.");
    expect(result.entries).toEqual([
      { kind: "EMAIL", placeholder: "[EMAIL_1]", value: "priya.sharma+billing@studio.co.in" },
    ]);
  });

  it("masks Indian 10-digit mobile numbers", () => {
    const result = expectRoundTrip("Call me on 9876543210 after 5pm.");
    expect(result.text).toBe("Call me on [PHONE_1] after 5pm.");
  });

  it("masks Indian phone numbers with spaces, dashes, and +91", () => {
    const source = "Numbers: +91 98765 43210, +91-91234-56789, (+91) 88888 77777, 76543-21098.";
    const result = expectRoundTrip(source);
    expect(result.text).toBe("Numbers: [PHONE_1], [PHONE_2], [PHONE_3], [PHONE_4].");
  });

  it("masks Indian landline with STD code", () => {
    const result = expectRoundTrip("Office landline is 022-26543210.");
    expect(result.text).toBe("Office landline is [PHONE_1].");
  });

  it("masks international phone numbers", () => {
    const source = "US: +1 415 555 0199, UK: +44 7700 900077, UAE: +971 50 123 4567, Alt: (415) 555-0144.";
    const result = expectRoundTrip(source);
    expect(result.text).toBe("US: [PHONE_1], UK: [PHONE_2], UAE: [PHONE_3], Alt: [PHONE_4].");
  });

  it("masks known Indian UPI IDs including phone-based VPAs", () => {
    const source = "Pay advance to rohit.verma@okhdfcbank or 9876543210@ybl.";
    const result = expectRoundTrip(source);
    expect(result.text).toBe("Pay advance to [UPI_1] or [UPI_2].");
    expect(result.entries.map((e) => e.kind)).toEqual(["UPI", "UPI"]);
  });

  it("masks custom-handle UPI ID when preceded by UPI context", () => {
    const result = expectRoundTrip("My UPI id is raju@localcoop for advance.");
    expect(result.text).toBe("My UPI id is [UPI_1] for advance.");
  });

  it("masks web links with embedded login credentials", () => {
    const source = "Staging preview: https://admin:s3cr3t@staging.bakery.in/panel.";
    const result = expectRoundTrip(source);
    expect(result.text).toBe("Staging preview: [URL_1].");
  });

  it("masks web links with personal tokens or API keys in query or hash", () => {
    const source =
      "Use https://app.example.com/invite?token=xyz987654 and https://app.example.com/cb#access_token=abc12345.";
    const result = expectRoundTrip(source);
    expect(result.text).toBe("Use [URL_1] and [URL_2].");
  });

  it("masks password-reset and magic-login links with path tokens", () => {
    const result = expectRoundTrip("Reset here: https://portal.example.com/reset-password/9f8e7d6c5b4a3210");
    expect(result.text).toBe("Reset here: [URL_1]");
  });

  it("masks Indian PAN numbers", () => {
    const result = expectRoundTrip("PAN for GST billing is ABCPK1234D.");
    expect(result.text).toBe("PAN for GST billing is [PAN_1].");
  });

  it("masks Aadhaar-like 12-digit numbers in spaced, dashed, and compact forms", () => {
    const source = "IDs: 2345 6789 0123, 3456-7890-1234, and 456789012345.";
    const result = expectRoundTrip(source);
    expect(result.text).toBe("IDs: [AADHAAR_1], [AADHAAR_2], and [AADHAAR_3].");
  });

  it("masks bank account numbers and IFSC codes next to bank keywords", () => {
    const source = "Account no: 00123456789012, IFSC: SBIN0001234.";
    const result = expectRoundTrip(source);
    expect(result.text).toBe("Account no: [BANK_1], IFSC: [BANK_2].");
  });

  it("masks 12-digit bank account as BANK rather than AADHAAR when labeled", () => {
    const result = expectRoundTrip("Transfer to A/C 123456789012 (HDFC Bank).");
    expect(result.text).toBe("Transfer to A/C [BANK_1] (HDFC Bank).");
    expect(result.entries[0]?.kind).toBe("BANK");
  });

  it("masks bank account with Hinglish keyword khata", () => {
    const result = expectRoundTrip("Mera khata number 99887766554433 hai.");
    expect(result.text).toBe("Mera khata number [BANK_1] hai.");
  });

  it("masks street address lines containing a PIN code", () => {
    const source = "Address: 42 MG Road, Indiranagar, Bengaluru 560038";
    const result = expectRoundTrip(source);
    expect(result.text).toBe("Address: [ADDRESS_1]");
  });

  it("masks standalone address line with dash before PIN code and India suffix", () => {
    const source = "Flat 4B, Prestige Shantiniketan, Whitefield, Bangalore - 560048, India";
    const result = expectRoundTrip(source);
    expect(result.text).toBe("[ADDRESS_1]");
  });

  it("masks names in sign-offs", () => {
    const source = "Please share the proposal by Friday.\nRegards, Priya Sharma";
    const result = expectRoundTrip(source);
    expect(result.text).toBe("Please share the proposal by Friday.\nRegards, [NAME_1]");
  });

  it("masks names in multiline sign-offs", () => {
    const source = "Looking forward to working together.\nWarm regards,\nRohan Mehta";
    const result = expectRoundTrip(source);
    expect(result.text).toBe("Looking forward to working together.\nWarm regards,\n[NAME_1]");
  });

  it("masks names in English introductions", () => {
    const source = "Hello, I am Kiran Rao. This is Neha Kapoor from the design team.";
    const result = expectRoundTrip(source);
    expect(result.text).toBe("Hello, I am [NAME_1]. This is [NAME_2] from the design team.");
  });

  it("masks names in Indian English and Hinglish introductions", () => {
    const source = "Hi, myself Deepak Joshi. Mera naam Amit Patel hai. Main Pooja Nair bol rahi hoon.";
    const result = expectRoundTrip(source);
    expect(result.text).toBe("Hi, myself [NAME_1]. Mera naam [NAME_2] hai. Main [NAME_3] bol rahi hoon.");
  });

  it("assigns the same placeholder to repeated identical values", () => {
    const source =
      "I am Rahul Verma. Email rahul@craft.in or cc rahul@craft.in.\nRegards, Rahul Verma";
    const result = expectRoundTrip(source);
    expect(result.text).toBe(
      "I am [NAME_1]. Email [EMAIL_1] or cc [EMAIL_1].\nRegards, [NAME_1]",
    );
    expect(result.entries).toHaveLength(2);
  });

  it("does not break round trip when source already contains [EMAIL_1]", () => {
    const source = "Keep literal [EMAIL_1] as example, real mail is dev@studio.in.";
    const result = expectRoundTrip(source);
    expect(result.text).toBe("Keep literal [EMAIL_1] as example, real mail is [EMAIL_2].");
    expect(result.entries).toEqual([
      { kind: "EMAIL", placeholder: "[EMAIL_2]", value: "dev@studio.in" },
    ]);
  });

  it("leaves literal placeholders untouched when no sensitive values exist", () => {
    const source = "Template uses [EMAIL_1] and [PHONE_1] markers.";
    const result = expectRoundTrip(source);
    expect(result.text).toBe(source);
    expect(result.entries).toEqual([]);
  });

  it("does not chain-replace when a masked value contains another placeholder token", () => {
    const source = "Link https://example.com/auth?token=[PHONE_1] and call 9876543210.";
    const result = expectRoundTrip(source);
    expect(result.text).toBe("Link [URL_1] and call [PHONE_2].");
  });

  it("preserves regex replacement metacharacters like $& and $1 during unmask", () => {
    const source = "Login https://user:p$1$$&@example.com/app for testing.";
    const result = expectRoundTrip(source);
    expect(result.text).toBe("Login [URL_1] for testing.");
  });

  it("restores placeholders even when AI reorders or duplicates them", () => {
    const { entries } = mask("Email a@b.co, call 9876543210.");
    const aiReply = "Contact [PHONE_1] first, then [EMAIL_1] (backup: [EMAIL_1]).";
    expect(unmask(aiReply, entries)).toBe(
      "Contact 9876543210 first, then a@b.co (backup: a@b.co).",
    );
  });

  // False-positive checks
  it("does not mask prices in Rs, INR, rupee symbol, or USD", () => {
    const source = "Budget is Rs 50,000 to ₹1,25,000 (around INR 500000 or $2,500 max).";
    const result = expectRoundTrip(source);
    expect(result.text).toBe(source);
    expect(result.entries).toEqual([]);
  });

  it("does not mask dates and years", () => {
    const source = "Launch on 15 February 2027, beta by 2026-12-31, review on 05/01/2027.";
    const result = expectRoundTrip(source);
    expect(result.text).toBe(source);
    expect(result.entries).toEqual([]);
  });

  it("does not mask page counts, order quantities, or 24x7", () => {
    const source = "Need 3 pages for 1000 orders a month, scaling to 100000 orders with 24x7 uptime.";
    const result = expectRoundTrip(source);
    expect(result.text).toBe(source);
    expect(result.entries).toEqual([]);
  });

  it("does not mask ordinary business websites or product names", () => {
    const source =
      "Reference sites: https://www.zomato.com/menu and https://acme.co.in/pricing?plan=pro. We use Shopify, Razorpay, and WhatsApp.";
    const result = expectRoundTrip(source);
    expect(result.text).toBe(source);
    expect(result.entries).toEqual([]);
  });

  it("does not mask non-name phrases after I am, This is, Thanks, or Regards", () => {
    const source =
      "I am looking for a 5 page website. This is urgent. Thanks, please share a quote.\nRegards,\nTeam BriefReady";
    const result = expectRoundTrip(source);
    expect(result.text).toBe(source);
    expect(result.entries).toEqual([]);
  });

  it("handles Hinglish client brief with emoji accurately", () => {
    const source = [
      "Namaste bhai 🙏 mera naam Suresh Kulkarni hai.",
      "Hume 5 pages ki website chahiye, budget Rs 50,000 hai, deadline 15 February 2027 🚀",
      "WhatsApp: +91 98201 45678 📞 ya mail suresh@kulkarnisweets.in 📧",
      "Advance UPI: suresh.sweets@okicici pe bhej dunga.",
      "Shop address: Shop No. 12, Linking Road, Bandra West, Mumbai 400050",
      "Reference: https://haldirams.com/sweets",
      "Thanks, Suresh Kulkarni 😊",
    ].join("\n");

    const result = expectRoundTrip(source);
    expect(result.text).toContain("[NAME_1]");
    expect(result.text).toContain("[PHONE_1]");
    expect(result.text).toContain("[EMAIL_1]");
    expect(result.text).toContain("[UPI_1]");
    expect(result.text).toContain("[ADDRESS_1]");
    // Non-PII stays visible
    expect(result.text).toContain("Rs 50,000");
    expect(result.text).toContain("15 February 2027");
    expect(result.text).toContain("5 pages");
    expect(result.text).toContain("https://haldirams.com/sweets");
    expect(result.text).toContain("🙏");
    expect(result.text).toContain("🚀");
    expect(result.text).toContain("😊");
    expect(result.text).not.toContain("Suresh Kulkarni");
    expect(result.text).not.toContain("98201 45678");
    expect(result.text).not.toContain("suresh@kulkarnisweets.in");
    expect(result.text).not.toContain("suresh.sweets@okicici");
    expect(result.text).not.toContain("400050");
  });

  it("handles emoji immediately adjacent to sensitive values", () => {
    const source = "📞+91 98765 43210 📧me@shop.in 🏠42 MG Road, Pune 411001";
    const result = expectRoundTrip(source);
    expect(result.text).toContain("[PHONE_1]");
    expect(result.text).toContain("[EMAIL_1]");
    expect(result.text).toContain("[ADDRESS_1]");
  });

  it("returns counts per kind from summary without leaking any values", () => {
    const source =
      "I am Ananya Rao. Mail a@b.in or c@d.in. Call 9876543210. PAN ABCDE1234F. Aadhaar 2345 6789 0123.";
    const { entries } = expectRoundTrip(source);
    const counts = summary(entries);

    expect(counts).toEqual({
      NAME: 1,
      EMAIL: 2,
      PHONE: 1,
      PAN: 1,
      AADHAAR: 1,
    });

    const serialized = JSON.stringify(counts);
    for (const entry of entries) {
      expect(serialized).not.toContain(entry.value);
    }
  });

  it("returns empty summary for empty entries", () => {
    expect(summary([])).toEqual({});
  });

  it("processes a 20,000+ character input quickly without backtracking", () => {
    const block =
      "We need 3 pages for 1000 orders, budget Rs 50,000, launch 15 February 2027, 24x7 support at https://acme.co.in. " +
      "Contact meera@acme.in or +91 98765 43210, UPI meera@okaxis, PAN ABCDE1234F, Account 12345678901234.\n";
    const repeats = Math.ceil(20_500 / block.length);
    const huge = block.repeat(repeats);
    expect(huge.length).toBeGreaterThanOrEqual(20_000);

    const start = performance.now();
    const masked = mask(huge);
    const restored = unmask(masked.text, masked.entries);
    const elapsedMs = performance.now() - start;

    expect(restored).toBe(huge);
    expect(elapsedMs).toBeLessThan(200);
  });

  it("handles a 20,000 character single line with no newlines quickly", () => {
    const singleLine = "a".repeat(19_950) + " 42 MG Road, Bengaluru 560038";
    expect(singleLine.length).toBeGreaterThan(19_950);

    const start = performance.now();
    const masked = mask(singleLine);
    const restored = unmask(masked.text, masked.entries);
    const elapsedMs = performance.now() - start;

    expect(restored).toBe(singleLine);
    expect(elapsedMs).toBeLessThan(200);
  });
});
