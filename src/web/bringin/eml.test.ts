import { describe, expect, it } from "vitest";
import { parseEml } from "./eml";

describe("parseEml", () => {
  it("extracts subject and readable body while dropping quoted reply history and signature", () => {
    const raw = [
      "From: Asha <asha@example.test>",
      "To: Ravi <ravi@example.test>",
      "Subject: Re: Bakery website",
      "Content-Type: text/plain; charset=utf-8",
      "",
      "Hi Ravi,",
      "",
      "We need home, menu and contact pages by 20 March.",
      "Budget is around 30,000.",
      "",
      "-- ",
      "Asha Patel",
      "Sweet Crumb Bakery",
      "",
      "On Mon, 12 Jan 2026 at 10:00, Ravi <ravi@example.test> wrote:",
      "> Could you share what pages you need?",
      "> Also your timeline.",
    ].join("\r\n");

    const text = parseEml(raw);
    expect(text).toContain("Bakery website");
    expect(text).toContain("We need home, menu and contact pages by 20 March.");
    expect(text).not.toContain("Asha Patel");
    expect(text).not.toContain("Could you share");
    expect(text).not.toContain("On Mon, 12 Jan 2026");
  });

  it("drops Gmail-style quoted replies and mobile signatures", () => {
    const raw = [
      "Subject: Logo brief",
      "Content-Type: text/plain; charset=utf-8",
      "",
      "Please make it minimal and bold.",
      "",
      "Sent from my iPhone",
      "",
      "On Tue, 10 Feb 2026 at 09:30, Team <team@example.test>",
      "wrote:",
      "> Any style notes?",
    ].join("\n");

    const text = parseEml(raw);
    expect(text).toContain("Please make it minimal and bold.");
    expect(text).not.toContain("Sent from my iPhone");
    expect(text).not.toContain("Any style notes");
  });

  it("reads multipart emails, prefers text/plain, and decodes quoted-printable UTF-8", () => {
    const raw = [
      "Subject: =?UTF-8?B?V2Vic2l0ZSDgpJrgpL/gpLjgpL7gpIgg4KSs4KWN4KSw4KWA4KSr?=",
      'Content-Type: multipart/alternative; boundary="bnd-123"',
      "",
      "--bnd-123",
      "Content-Type: text/plain; charset=utf-8",
      "Content-Transfer-Encoding: quoted-printable",
      "",
      "Budget is =E2=82=B920,000 for the landing =",
      "page.",
      "",
      "-----Original Message-----",
      "From: Ravi <ravi@example.test>",
      "Sent: Monday, Jan 12, 2026 9:00 AM",
      "To: Asha <asha@example.test>",
      "Old thread text.",
      "--bnd-123",
      "Content-Type: text/html; charset=utf-8",
      "",
      "<p>HTML copy</p>",
      "--bnd-123--",
    ].join("\r\n");

    const text = parseEml(raw);
    expect(text).toContain("Budget is ₹20,000 for the landing page.");
    expect(text).not.toContain("Old thread text");
    expect(text).not.toContain("HTML copy");
  });

  it("falls back to text/html with base64 when no text/plain part exists", () => {
    const html = "<html><head><style>p{color:red}</style></head><body><p>We need <b>3 pages</b> &amp; a form.</p><div>-- <br>Signature</div></body></html>";
    const encoded = Buffer.from(html, "utf8").toString("base64");
    const raw = [
      "Subject: Site request",
      "Content-Type: text/html; charset=utf-8",
      "Content-Transfer-Encoding: base64",
      "",
      encoded,
    ].join("\r\n");

    const text = parseEml(raw);
    expect(text).toContain("We need 3 pages & a form.");
    expect(text).not.toContain("color:red");
    expect(text).not.toContain("Signature");
  });
});

describe("parseEml with awkward bodies", () => {
  const mail = (type: string, encoding: string, body: string) => `Content-Type: ${type}\nContent-Transfer-Encoding: ${encoding}\n\n${body}`;

  it("uses the html body when the plain part is only a signature or quote", () => {
    for (const plain of ["-- \nAsha", "> old line", "Sent from my iPhone"]) {
      const raw = `Content-Type: multipart/alternative; boundary=b\n\n--b\nContent-Type: text/plain\n\n${plain}\n--b\nContent-Type: text/html\n\n<p>Need a menu page.</p>\n--b--`;
      expect(parseEml(raw)).toBe("Need a menu page.");
    }
  });

  it("keeps unencoded non-ASCII in quoted-printable", () => {
    expect(parseEml(mail("text/plain; charset=utf-8", "quoted-printable", "Budget ₹15,000 =E2=82=B9"))).toBe("Budget ₹15,000 ₹");
  });

  it("decodes base64 with missing padding or stray characters", () => {
    const encoded = Buffer.from("We need a site!!", "utf8").toString("base64").replace(/=+$/, "");
    for (const body of [encoded, `${encoded.slice(0, 4)}!${encoded.slice(4)}`, `${encoded}==\n*`]) {
      expect(parseEml(mail("text/plain", "base64", body))).toBe("We need a site!!");
    }
  });

  it("keeps html table cells apart and rows on their own lines", () => {
    const html = "<table>\n<tr>\n  <td><p>Logo</p></td>\n  <td>₹15,000</td>\n</tr><tr><th>Site</th><td> </td><td>₹30,000</td></tr></table>";
    expect(parseEml(mail("text/html", "8bit", html)).replace(/\n+/g, "\n").replace(/ *\n */g, "\n")).toBe("Logo | ₹15,000\nSite | ₹30,000");
  });
});
