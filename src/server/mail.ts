import type { EmailDraft, Snapshot } from "../loop/types";

export interface Message { to: string; subject: string; text: string; id?: string }
export interface Mailer { ready: boolean; send(message: Message): Promise<boolean> }
export interface MailEnv { RESEND_API_KEY?: string; MAIL_FROM?: string }

const ADDRESS = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$/;

/** One plain address: no name, no list, no line break. */
export const isEmail = (value: string) => value.length <= 254 && ADDRESS.test(value);

export function createMailer(env: MailEnv, fetcher: (url: string, init: RequestInit) => Promise<Response> = (url, init) => fetch(url, init)): Mailer {
  const key = env.RESEND_API_KEY?.trim();
  const from = env.MAIL_FROM?.trim();
  if (!key || !from) return { ready: false, send: async () => false };
  return {
    ready: true,
    async send({ to, subject, text, id }) {
      if (!isEmail(to) || /[\r\n]/.test(subject)) return false;
      try {
        const response = await fetcher("https://api.resend.com/emails", {
          method: "POST",
          headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", ...(id ? { "Idempotency-Key": id } : {}) },
          body: JSON.stringify({ from, to: [to], subject, text }),
          signal: AbortSignal.timeout(10_000),
        });
        return response.ok;
      } catch {
        return false;
      }
    },
  };
}

/** Where the client link goes. The key is put in only when the mail is sent or shown to the owner. */
export const LINK = "{{link}}";

const wording = {
  questions: ["A few questions about your project", "There are a few questions before the work can go ahead."],
  reminder: ["Reminder: questions about your project", "This is a reminder. These questions are still waiting for your answer."],
  signoff: ["Please check and sign off your project brief", "Please check what is agreed and what is still open. If it is right, sign it off."],
} as const;

/** One line, with no web address: the only link in our mail is ours. */
const clean = (value: string) => value.replace(/(?:[a-z][a-z0-9+.-]*:\/\/|www\.)\S+/gi, "[link removed]")
  .replaceAll(LINK, "").replace(/[\p{Cc}\p{Cf}\u2028\u2029\s]+/gu, " ").trim();

export function draftEmail(purpose: EmailDraft["purpose"], snapshot: Snapshot, expiresAt: number, answered: string[] = []): Omit<EmailDraft, "id"> {
  const [subject, opening] = wording[purpose];
  const title = clean(snapshot.title);
  const questions = purpose === "signoff" ? [] : snapshot.questions.filter((question) => !answered.includes(question.id));
  const body = [
    "Hello,", "", opening, `Project: ${title}`, "",
    ...questions.map(({ ask, options }, index) =>
      `${index + 1}. ${clean(ask)}${options.length ? ` (${options.map(clean).join(" / ")})` : ""}`),
    ...(questions.length ? [""] : []),
    `Open this link to ${purpose === "signoff" ? "sign off" : "answer"}:`, LINK, "",
    `The person working with you on "${title}" asked BriefReady to send this email.`,
    "To stop reminders, send an answer or a comment from the link. To stop all emails, ask for that in the comment.",
    ...(expiresAt ? [`This link and everything in it is erased on ${new Date(expiresAt).toISOString().slice(0, 10)}.`] : []),
  ].join("\n");
  return { purpose, subject, body };
}
