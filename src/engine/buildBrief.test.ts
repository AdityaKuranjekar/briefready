import { expect, test } from "vitest";
import { addUserItem, buildBrief, editItem, removeItem, withCondition } from "./buildBrief";
import { ALWAYS_NEEDED, DECISIONS } from "./decisions";
import type { Brief, ExtractedPoint, ItemType } from "./types";

function point(type: ItemType, quote: string, decisionId?: string, answer = quote): ExtractedPoint {
  return { type, title: quote, quote, settles: decisionId ? [{ decisionId, quote: answer }] : [] };
}

function item(brief: Brief, type: ItemType) {
  const found = brief.items.find((entry) => entry.type === type);
  if (!found) throw new Error(`Missing test item ${type}`);
  return found;
}

const questionIds = (brief: Brief) => [...brief.questions, ...brief.laterQuestions].map(({ id }) => id);

test("rejects invented and negated quotes and reports their sentences as unused", () => {
  const brief = buildBrief("No booking. A note.", [point("booking", "booking"), point("style", "blue style")]);
  expect(brief.rejected.map(({ reason }) => reason)).toEqual(["negated", "quote-not-found"]);
  expect(brief.unused.map(({ quote }) => quote)).toEqual(["No booking.", "A note."]);
  expect(brief.items.map(({ type }) => type)).toEqual(ALWAYS_NEEDED);
});

test.each(["modern", "simple and clean", "ASAP", "quickly", "soon", "reasonable", "a very modern website"])(
  "treats %j without detail as vague", (quote) => {
    const brief = buildBrief(`🎨 ${quote}.`, [point("style", quote, "style.reference")]);
    expect(item(brief, "style")).toMatchObject({ label: "unclear", place: "waiting", openDecisions: ["style.reference"] });
    expect(item(brief, "style").vagueWords.length).toBeGreaterThan(0);
  },
);

test("keeps concrete evidence that also contains a vague word", () => {
  const text = "A clean design like example.com";
  const brief = buildBrief(text, [point("style", text, "style.reference", "example.com")]);
  expect(item(brief, "style")).toMatchObject({ label: "confirmed", place: "clear", openDecisions: [] });
  expect(item(brief, "style").vagueWords.map(({ quote }) => quote)).toEqual(["clean"]);
});

test.each([
  ["Maybe we need a booking system.", "booking system"],
  ["Instant booking. Actually, booking needs my approval.", "Instant booking"],
])("leaves uncertain evidence waiting for %j", (source, quote) => {
  const brief = buildBrief(source, [point("booking", quote, "booking.how")]);
  expect(item(brief, "booking")).toMatchObject({ label: "unclear", place: "waiting", openDecisions: ["booking.how"] });
});

test.each([
  ["Booking is required.", "instant booking", "booking.how"],
  ["Booking is required. Maybe use my calendar.", "use my calendar", "booking.how"],
  ["Booking is required. Do not use my calendar.", "use my calendar", "booking.how"],
  ["Booking is required. Use my calendar. Actually, use your calendar.", "use my calendar", "booking.how"],
  ["Booking is required. Use my calendar.", "use my calendar", "pages.list"],
])("does not settle booking with %j / %j / %j", (source, answer, id) => {
  const brief = buildBrief(source, [point("booking", "Booking is required", id, answer)]);
  expect(item(brief, "booking")).toMatchObject({ label: "confirmed", place: "waiting", openDecisions: ["booking.how"] });
});

test("includes supported decisions in evidence and excludes their sentences from unused", () => {
  const source = "We need booking. 🎨 Confirm each one manually. One more thought.";
  const brief = buildBrief(source, [point("booking", "need booking", "booking.how", "Confirm each one manually")]);
  expect(item(brief, "booking")).toMatchObject({ label: "confirmed", place: "clear", openDecisions: [] });
  expect(item(brief, "booking").evidence.map(({ quote }) => quote)).toEqual(["need booking", "Confirm each one manually"]);
  expect(brief.unused.map(({ quote }) => quote)).toEqual(["One more thought."]);
});

test("creates waiting placeholders for all needed types when the source is empty", () => {
  const brief = buildBrief("", []);
  expect(brief.items.map(({ type, label, place }) => [type, label, place])).toEqual(
    ALWAYS_NEEDED.map((type) => [type, "missing", "waiting"]),
  );
  expect(questionIds(brief)).toEqual(["content.who", "deadline.date", "approval.who"]);
});

test("deduplicates overlapping points transitively and combines their answers", () => {
  const source = "Home About Contact Services. One page only.";
  const brief = buildBrief(source, [
    point("pages", "Home About"), point("pages", "Contact Services"),
    point("pages", "About Contact", "pages.list", "One page only"), point("pages", "Home About"),
    point("content", "About Contact"),
  ]);
  expect(brief.items.filter(({ type }) => type === "pages")).toHaveLength(1);
  expect(item(brief, "pages")).toMatchObject({ place: "clear", evidence: expect.arrayContaining([
    expect.objectContaining({ quote: "One page only" }),
  ]) });
  expect(item(brief, "pages").evidence).toHaveLength(4);
  expect(item(brief, "content").place).toBe("waiting");
});

test("keeps same-type points with distinct evidence and ranks the questions by reach and table order", () => {
  const brief = buildBrief("One page. Launch video. Event video. Bank transfer. Logo.", [
    point("pages", "One page"), point("video", "Launch video"), point("video", "Event video"),
    point("payments", "Bank transfer"), point("logo", "Logo"),
  ]);
  expect(brief.questions.map(({ id }) => id)).toEqual(["video.length", "pages.list", "payments.how"]);
  expect(brief.questions[0]?.itemIds).toHaveLength(2);
  expect(brief.laterQuestions.map(({ id }) => id)).toEqual([
    "logo.use", "deadline.date", "video.footage", "video.channel", "content.who", "logo.deliverables", "logo.reference", "approval.who", "upkeep.who",
  ]);
});

test("keeps a stated date clear, as a wish, while other work is open", () => {
  const brief = buildBrief("Due on 5 June. An app. A logo.", [
    point("deadline", "Due on 5 June", "deadline.date"), point("app", "An app"), point("logo", "A logo"),
  ]);
  expect(item(brief, "deadline")).toMatchObject({ label: "confirmed", place: "clear", reason: "Their wish, not your promise. You confirm the date with the price." });
  const updated = removeItem(brief, item(brief, "app").id);
  expect(item(updated, "deadline").place).toBe("clear");
  expect(questionIds(updated)).not.toContain("app.platform");
  expect(updated.unused.map(({ quote }) => quote)).toContain("An app.");
});

test("dropping an open decision on edit refreshes the question and deadline placement", () => {
  const brief = buildBrief("Due on 5 June. An app.", [
    point("deadline", "Due on 5 June", "deadline.date"), point("app", "An app"),
  ]);
  const updated = editItem(brief, item(brief, "app").id, { openDecisions: [] });
  expect(questionIds(updated)).not.toContain("app.platform");
  expect(item(updated, "app")).toMatchObject({ label: "unclear", place: "waiting" });
  expect(item(updated, "deadline").place).toBe("clear");
});

test("a condition gives an unclear item conditional placement without promoting its label", () => {
  const brief = buildBrief("Maybe a logo.", [point("logo", "logo")]);
  const { id } = item(brief, "logo");
  const updated = withCondition(brief, id, "  If you send the artwork  ");
  expect(item(updated, "logo")).toMatchObject({ label: "unclear", place: "clear-if", condition: "If you send the artwork" });
  expect(questionIds(updated)).toContain("logo.exists");
  expect(item(withCondition(updated, id, "  "), "logo")).toMatchObject({ label: "unclear", place: "waiting" });
  expect(item(brief, "logo").condition).toBeUndefined();
});

test("adds and edits user items with no client evidence and recomputes decisions for a new type", () => {
  const brief = buildBrief("The client shared an idea.", []);
  const added = addUserItem(brief, { type: "app", title: "Mobile app" });
  const userItem = item(added, "app");
  expect(userItem).toMatchObject({ origin: "user", evidence: [], label: "unclear", openDecisions: ["app.platform", "app.features"] });
  const edited = editItem(added, userItem.id, { type: "form", title: "Contact form" });
  expect(item(edited, "form")).toMatchObject({ id: userItem.id, title: "Contact form", openDecisions: ["form.fields"] });
  expect(questionIds(edited)).not.toContain("app.platform");
  expect(edited.unused).toEqual(brief.unused);
  expect(brief.items).toHaveLength(ALWAYS_NEEDED.length);
  const another = addUserItem(added, "app", "Second app");
  expect(new Set(another.items.map(({ id }) => id)).size).toBe(another.items.length);
});

test("handles missing edit and remove targets without changing the brief", () => {
  const brief = buildBrief("Nothing else.", []);
  expect(editItem(brief, "absent", { title: "Example" })).toEqual(brief);
  expect(removeItem(brief, "absent")).toEqual(brief);
});

test("preserves exact spans, consistent placement and deterministic output across decisions and text variants", () => {
  for (const { id, type } of DECISIONS) {
    for (const [prefix, evidence] of [["🎨 ", "Cafe\u0301\r\nportal"], ["👩‍💻 ", "CAFÉ portal"], ["", "Café   portal"]] as const) {
      for (const answer of ["Café portal", "invented answer"]) {
        const source = `${prefix}${evidence}. Another sentence.`;
        const points = [point(type, "café portal", id, answer)];
        const brief = buildBrief(source, points);
        expect(buildBrief(source, points)).toEqual(brief);
        const conditional = withCondition(brief, item(brief, type).id, "If the client agrees");
        for (const version of [brief, conditional, addUserItem(conditional, "form", "New form")]) {
          for (const current of version.items) {
            for (const span of [...current.evidence, ...current.vagueWords]) {
              expect(span.quote).toBe(source.slice(span.start, span.end));
            }
            if (current.place === "clear") expect(current.openDecisions).toEqual([]);
          }
          for (const span of version.unused) expect(span.quote).toBe(source.slice(span.start, span.end));
        }
      }
    }
  }
});
