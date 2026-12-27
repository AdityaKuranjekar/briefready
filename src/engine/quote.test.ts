import { expect, test } from "vitest";
import { locateAll, locateQuote } from "./quote";

test.each([
  ["One PAGE", "one page", "One PAGE"],
  ["We need a  contact\r\n\tform.", "contact form", "contact\r\n\tform"],
  ["A\u00a0contact form", "a contact form", "A\u00a0contact form"],
  ["Use “Alice’s logo”", '"Alice\'s logo"', "“Alice’s logo”"],
  ["home—about–contact", "home-about-contact", "home—about–contact"],
  ["cafe\u0301 prices", "CAFÉ prices", "cafe\u0301 prices"],
  ["Café prices", "Cafe\u0301 prices", "Café prices"],
  ["🎨 use Café", "use café", "use Café"],
  ["Send 👩‍💻 today", "send 👩‍💻 today", "Send 👩‍💻 today"],
  ["한글 안내", "한글", "한글"],
  ["ΟΣ", "ος", "ΟΣ"],
  ["Straße", "STRASSE", "Straße"],
  ["We need a logo!", "  logo  ", "logo"],
])("locates %s using %s", (source, quote, expected) => {
  const start = source.indexOf(expected);
  expect(locateQuote(source, quote)).toEqual({ start, end: start + expected.length, quote: expected });
});

test.each([
  ["a logo", ""], ["a logo", " \n "], ["a logo", "a"], ["📱 123", "📱 123"],
  ["catalog", "log"], ["catalog", "cat"], ["myform", "form"], ["form2", "form"],
  ["logo_name", "logo"], ["écart", "cart"], ["𐐀form", "form"], ["book", "app"], ["don’t", "don"],
])("rejects invalid evidence %j / %j", (source, quote) => {
  expect(locateQuote(source, quote)).toBeNull();
  expect(locateAll(source, quote)).toEqual([]);
});

test("returns all occurrences in order, including overlapping phrases", () => {
  const source = "Go go GO";
  expect(locateAll(source, "go go")).toEqual([
    { start: 0, end: 5, quote: "Go go" }, { start: 3, end: 8, quote: "go GO" },
  ]);
  expect(locateQuote(source, "go go")).toEqual(locateAll(source, "go go")[0]);
});
