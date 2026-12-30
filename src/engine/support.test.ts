import { expect, test } from "vitest";
import { locateQuote } from "./quote";
import { checkSupport, sentences } from "./support";

test.each([
  ["We need a contact form.", "contact form", "ok"],
  ["No contact form.", "contact form", "negated"],
  ["We do not need a form.", "form", "negated"],
  ["We don’t need a form.", "form", "negated"],
  ["A website without a contact form.", "contact form", "negated"],
  ["No design changes. We need a contact form.", "contact form", "ok"],
  ["We need a contact form. no online payments.", "contact form", "ok"],
  ["Contact form nahi chahiye.", "contact form", "negated"],
  ["Contact form mat banana.", "contact form", "negated"],
  ["No\ncontact form.", "contact form", "negated"],
  ["Maybe a contact form.", "contact form", "hedged"],
  ["A contact form, if   possible.", "contact form", "hedged"],
  ["We might add a contact form.", "contact form", "hedged"],
  ["I'm not sure about a contact form.", "contact form", "hedged"],
  ["Shayad contact form chahiye.", "contact form", "hedged"],
  ["Maybe a contact form, but no emails.", "contact form", "hedged"],
  ["Blue logo. Actually, the logo should be red.", "Blue logo", "corrected"],
  ["Blue logo. Text is ready. Use a red logo instead.", "Blue logo", "corrected"],
  ["Blue logo. Actually, the colors can wait. Scrap that logo.", "Blue logo", "corrected"],
  ["Blue logo. Scrap that.", "Blue logo", "corrected"],
  ["Site by 15 January. Budget Rs 40000. Make it 20 January.", "15 January", "corrected"],
  ["Site by 15 January. Budget Rs 40000. Make it 20 January.", "Rs 40000", "ok"],
  ["Site by 15 January. Move it to Jan 20.", "15 January", "corrected"],
  ["Blue logo. Actually, the form needs a phone field.", "Blue logo", "ok"],
  ["Blue logo. Use a contact form instead.", "Blue logo", "ok"],
  ["Blue logo. Actually, use a red one.", "Blue logo", "corrected"],
  ["Blue logo. Use red instead.", "Blue logo", "corrected"],
  ["Blue logo. I have text. Scrap that.", "Blue logo", "ok"],
  ["Blue logo. Use the logo I sent.", "Blue logo", "ok"],
  ["Blue logo. Actually, the logo should be red.", "logo should be red", "ok"],
  ["Blue logo. Uski jagah red logo.", "Blue logo", "corrected"],
])("classifies %j for %j as %s", (source, quote, expected) => {
  const span = locateQuote(source, quote);
  expect(span).not.toBeNull();
  expect(checkSupport(source, span!)).toBe(expected);
});

test("sentence spans retain punctuation and original UTF-16 offsets", () => {
  const source = '  🎨 “Use example.com.”\r\n\r\n Budget 2.5k?\n Yes!  ';
  const spans = sentences(source);
  expect(spans.map(({ quote }) => quote)).toEqual(['🎨 “Use example.com.”', "Budget 2.5k?", "Yes!"]);
  for (const span of spans) expect(source.slice(span.start, span.end)).toBe(span.quote);
});
