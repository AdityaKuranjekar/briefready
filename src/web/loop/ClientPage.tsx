import { useCallback, useEffect, useRef, useState } from "react";
import { LIMITS, type ClientReply, type ClientView } from "../../loop/types";
import { Button } from "../Buttons";
import { CLIENT_COPY, type ClientLang, clientProblemText } from "../i18n/client";
import { LanguageSwitch, useClientLang } from "../i18n/LanguageSwitch";
import { createLoopApi, LoopError, parseLoopLink, type Link, type LoopApi } from "./api";
import { day, kept, Points } from "./Parts";
import "../home/world.css";
import "../styles.css";
import "./loop.css";

export interface Draft { picks: Record<string, string>; texts: Record<string, string>; comment: string }
const emptyDraft: Draft = { picks: {}, texts: {}, comment: "" };

/** Typed words win over a tapped option. Returns null when there is nothing to send. */
export function buildReply(view: ClientView, draft: Draft): ClientReply | null {
  const answers = view.snapshot.questions.filter((q) => !view.answered.includes(q.id)).flatMap((q) => {
    // A choice tapped before the questions changed may no longer be offered.
    const picked = q.options.find((option) => option === draft.picks[q.id]);
    const text = draft.texts[q.id]?.trim() || picked;
    return text ? [{ questionId: q.id, text }] : [];
  });
  const comment = draft.comment.trim();
  if (!answers.length && !comment) return null;
  return { version: view.snapshot.version, answers, ...(comment ? { comment } : {}) };
}

interface FormProps {
  view: ClientView; draft: Draft; name: string; busy: boolean; problem: string; notice?: string; lang?: ClientLang;
  onDraft(draft: Draft): void; onName(name: string): void; onSend(): void; onSign(): void; onRefresh(): void;
}

export function ClientForm({ view, draft, name, busy, problem, notice, lang = "en", onDraft, onName, onSend, onSign, onRefresh }: FormProps) {
  const { snapshot, signoff, state } = view;
  const copy = CLIENT_COPY[lang];
  const open = snapshot.questions.filter((q) => !view.answered.includes(q.id));
  const closed = !!signoff || state === "stopped";
  const asking = !closed && open.length > 0;
  const understood = (
    <section aria-labelledby="understood">
      <h2 id="understood">{copy.understoodHeading}</h2>
      <Points points={snapshot.points} lang={lang} />
    </section>
  );
  // Questions come first while there are any: they are why the client opened the link.
  return (
    <>
      <h1>{snapshot.title}</h1>
      <p className="quiet">{copy.intro}</p>
      {notice && <p role="status" className="notice">{notice}</p>}
      {signoff && <p role="status" className="notice">{copy.signedOffBy(signoff.name, day(signoff.at, lang))}</p>}
      {state === "stopped" && !signoff && <p role="status" className="notice">{copy.stopped}</p>}
      {!asking && understood}
      {!closed && (
        <form onSubmit={(event) => { event.preventDefault(); onSend(); }}>
          <fieldset className="loop-plain" disabled={busy}>
            <legend><h2>{copy.questionsHeading}</h2></legend>
            {!open.length && <p className="quiet">{copy.noQuestions}</p>}
            {open.map((q) => (
              <fieldset key={q.id} className="loop-question">
                <legend>{q.ask}</legend>
                {q.options.map((option) => (
                  <label key={option} className="loop-option">
                    <input type="radio" name={q.id} checked={draft.picks[q.id] === option && !draft.texts[q.id]}
                      onChange={() => onDraft({ ...draft, picks: { ...draft.picks, [q.id]: option }, texts: { ...draft.texts, [q.id]: "" } })} />
                    <span>{option}</span>
                  </label>
                ))}
                <label>{copy.ownWords}
                  <textarea rows={2} maxLength={LIMITS.text} value={draft.texts[q.id] ?? ""}
                    onChange={(e) => onDraft({ ...draft, texts: { ...draft.texts, [q.id]: e.target.value } })} />
                </label>
              </fieldset>
            ))}
            <label>{copy.commentOptional}
              <textarea rows={3} maxLength={LIMITS.comment} value={draft.comment}
                onChange={(e) => onDraft({ ...draft, comment: e.target.value })} />
            </label>
            <Button variant="primary" type="submit" disabled={busy || !buildReply(view, draft)}>{busy ? copy.sending : copy.send}</Button>
          </fieldset>
        </form>
      )}
      {asking && understood}
      {!closed && state === "ready" && (
        <form onSubmit={(event) => { event.preventDefault(); onSign(); }}>
          <h2>{copy.signOffHeading}</h2>
          <p>{copy.signOffMeaning}</p>
          <label>{copy.yourName}
            <input autoComplete="name" maxLength={LIMITS.name} value={name} onChange={(e) => onName(e.target.value)} />
          </label>
          <Button variant="primary" type="submit" disabled={busy || !name.trim()}>{copy.signOffButton}</Button>
        </form>
      )}
      {!closed && state !== "ready" && <p className="quiet">{copy.signOffLater}</p>}
      {problem && <p role="alert" className="error">{problem}</p>}
      {!closed && <Button className="txt" onClick={onRefresh} disabled={busy}>{copy.checkUpdates}</Button>}
      <p className="quiet">{kept(view.expiresAt, lang)}</p>
    </>
  );
}

type NoticeKind = "sent" | "signed" | "conflict";

function LiveClient({ link, api, lang }: { link: Link; api: LoopApi; lang: ClientLang }) {
  const [view, setView] = useState<ClientView>();
  const [draft, setDraft] = useState(emptyDraft);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [problemStatus, setProblemStatus] = useState<number | null>(null);
  const [noticeKind, setNoticeKind] = useState<NoticeKind | null>(null);
  const [goneStatus, setGoneStatus] = useState<number | null>(null);
  const top = useRef<HTMLDivElement>(null);
  const copy = CLIENT_COPY[lang];

  const fail = useCallback((error: unknown) => {
    const status = error instanceof LoopError ? error.status : 500;
    if (error instanceof LoopError && [403, 404, 410].includes(error.status)) setGoneStatus(status);
    else setProblemStatus(status);
  }, []);
  const load = useCallback(async () => {
    setProblemStatus(null);
    try { setView(await api.client(link.id, link.key)); } catch (error) { fail(error); }
  }, [api, link.id, link.key, fail]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { if (noticeKind) top.current?.focus(); }, [noticeKind]);

  async function send(request: () => Promise<ClientView>, done: "sent" | "signed", sent: boolean) {
    setBusy(true);
    setProblemStatus(null);
    setNoticeKind(null);
    try {
      setView(await request());
      if (sent) setDraft(emptyDraft);
      setNoticeKind(done);
    } catch (error) {
      // What was typed stays on screen while the new version loads.
      if (error instanceof LoopError && error.status === 409) {
        await load();
        setNoticeKind("conflict");
      } else fail(error);
    } finally {
      setBusy(false);
    }
  }

  const problem = problemStatus === null ? "" : clientProblemText(problemStatus, lang);
  const notice = noticeKind === "sent" ? copy.sentThanks
    : noticeKind === "signed" ? copy.signedOffThanks
    : noticeKind === "conflict" ? clientProblemText(409, lang)
    : "";

  if (goneStatus !== null) return <p role="alert">{clientProblemText(goneStatus, lang)}</p>;
  if (!view) return problem
    ? <><p role="alert" className="error">{problem}</p><Button variant="primary" onClick={() => void load()}>{copy.tryAgain}</Button></>
    : <p role="status">{copy.loading}</p>;
  return (
    <div ref={top} tabIndex={-1}>
      <ClientForm view={view} draft={draft} name={name} busy={busy} problem={problem} notice={notice} lang={lang}
        onDraft={setDraft} onName={setName} onRefresh={() => void load()}
        onSend={() => {
          const reply = buildReply(view, draft);
          if (reply) void send(() => api.reply(link.id, link.key, reply), "sent", true);
        }}
        onSign={() => void send(() => api.signoff(link.id, link.key, { version: view.snapshot.version, name: name.trim() }), "signed", false)} />
    </div>
  );
}

const defaultApi = createLoopApi();

export function ClientPage({ hash = window.location.hash, api = defaultApi, initialLang }: { hash?: string; api?: LoopApi; initialLang?: ClientLang }) {
  const link = parseLoopLink(hash, "c");
  const [lang, setLang] = useClientLang(initialLang);
  const pageRef = useRef<HTMLElement>(null);
  return (
    <main ref={pageRef} className="loop loop-page" lang={lang}>
      <div className="lang-bar">
        <LanguageSwitch lang={lang} onChange={setLang} targetRef={pageRef} />
      </div>
      {link ? <LiveClient key={hash} link={link} api={api} lang={lang} /> : <p role="alert">{CLIENT_COPY[lang].incompleteLink}</p>}
    </main>
  );
}
