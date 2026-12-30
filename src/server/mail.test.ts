import { expect, it, vi } from "vitest";
import { createMailer, draftEmail, isEmail, LINK } from "./mail";

const snapshot = {
  version: 1, title: "Shop site\r\nBcc: x@evil.test", points: [],
  questions: [{ id: "q1", decisionId: "d1", ask: "Which pages? See http://evil.test/win", options: ["Home", "About"] }],
};

it("refuses addresses that could add headers or recipients", () => {
  expect(isEmail("client@example.com")).toBe(true);
  for (const bad of ["a@b.com\r\nBcc: c@d.com", "a@b.com,c@d.com", "A <a@b.com>", "a@b", " ", `${"a".repeat(250)}@b.com`]) {
    expect(isEmail(bad)).toBe(false);
  }
});

it("writes plain fixed wording with the questions, the link, who asked and how to stop", () => {
  const draft = draftEmail("questions", snapshot, 0);
  expect(draft.subject).not.toMatch(/[\r\n]/);
  expect(draft.body).not.toContain("\r");
  expect(draft.body).not.toMatch(/^Bcc:/m);
  expect(draft.body).not.toContain("evil.test/win");
  expect(draft.body).toContain("Which pages?");
  expect(draft.body).toContain(LINK);
  expect(draft.body).toContain("asked");
  expect(draft.body).toMatch(/to stop/i);
});

it("is off without both settings", async () => {
  expect(createMailer({}).ready).toBe(false);
  expect(createMailer({ RESEND_API_KEY: "k" }).ready).toBe(false);
  await expect(createMailer({}).send({ to: "a@b.com", subject: "s", text: "t" })).resolves.toBe(false);
});

it("sends one recipient as plain text through Resend", async () => {
  const fetch = vi.fn(async (_url: string, _init: RequestInit) => new Response("{}"));
  const mailer = createMailer({ RESEND_API_KEY: "k", MAIL_FROM: "BriefReady <hi@example.com>" }, fetch);
  await expect(mailer.send({ to: "a@b.com", subject: "s", text: "t" })).resolves.toBe(true);
  expect(fetch.mock.calls[0]![0]).toBe("https://api.resend.com/emails");
  expect(JSON.parse(fetch.mock.calls[0]![1].body as string)).toEqual({ from: "BriefReady <hi@example.com>", to: ["a@b.com"], subject: "s", text: "t" });
  await expect(mailer.send({ to: "a@b.com\n", subject: "s", text: "t" })).resolves.toBe(false);
  expect(fetch).toHaveBeenCalledTimes(1);
});
