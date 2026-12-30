import { ReceiptDownload } from "../receipt/ReceiptDownload";
import { useCallback, useEffect, useRef, useState } from "react";
import { LIMITS, type ClientReply, type ClientView } from "../../loop/types";
import { Button } from "../Buttons";
import { CLIENT_COPY, type ClientLang, clientProblemText } from "../i18n/client";
import { LanguageSwitch, useClientLang } from "../i18n/LanguageSwitch";
import { createLoopApi, LoopError, parseLoopLink, type Link, type LoopApi } from "./api";
import { useLive } from "./live";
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

/** True when showing `next` would take away, or change the meaning of, something typed and not yet sent. */
export function wouldDropTyping(view: ClientView, next: ClientView, draft: Draft, name: string): boolean {
  const typed = Object.keys(draft.texts).filter((id) => draft.texts[id]?.trim());
  const closed = !!next.signoff || next.state === "stopped";
  if (name.trim() && (closed || next.state !== "ready")) return true;
  if (!typed.length && !draft.comment.trim()) return false;
  return closed || next.snapshot.version !== view.snapshot.version ||
    typed.some((id) => next.answered.includes(id) || !next.snapshot.questions.some((q) => q.id === id));
}

const heldText: Record<ClientLang, string> = {
  en: "Something changed. Your typing is still here. Copy it if you need it, then check for updates.",
  hi: "कुछ बदला है। आपका लिखा हुआ अभी यहीं है। ज़रूरत हो तो उसे कॉपी करें, फिर नया अपडेट देखें।",
};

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
  const something = view.agreed.length > 0 || snapshot.points.some(({ status }) => status === "confirmed");
  const understood = (
    <section aria-labelledby="understood">
      <h2 id="understood">{copy.understoodHeading}</h2>
      <Points points={snapshot.points} lang={lang} />
      {view.agreed.length > 0 && <>
        <h3>{copy.agreedHeading}</h3>
        <dl className="loop-agreed">{view.agreed.map(({ ask, answer }) => <div key={ask}><dt>{ask}</dt><dd>{answer}</dd></div>)}</dl>
      </>}
    </section>
  );
  // Questions come first while there are any: they are why the client opened the link.
  const comment = (
    <label>{copy.commentOptional}
      <textarea rows={3} maxLength={LIMITS.comment} value={draft.comment}
        onChange={(e) => onDraft({ ...draft, comment: e.target.value })} />
    </label>
  );
  const send = <Button variant="primary" type="submit" disabled={busy || !buildReply(view, draft)}>{busy ? copy.sending : copy.send}</Button>;
  return (
    <>
      <h1>{snapshot.title}</h1>
      <p className="quiet">{copy.intro}</p>
      {notice && <p role="status" className="notice">{notice}</p>}
      {signoff && <p role="status" className="notice">{copy.signedOffBy(signoff.name, day(signoff.at, lang))}</p>}
      {view.receipt && <ReceiptDownload receipt={view.receipt} words={copy.receipt} />}
      {state === "stopped" && !signoff && <p role="status" className="notice">{copy.stopped}</p>}
      {!asking && understood}
      {!closed && (
        <form onSubmit={(event) => { event.preventDefault(); onSend(); }}>
          <fieldset className="loop-plain" disabled={busy}>
            <legend><h2>{open.length ? copy.questionsHeading : copy.noQuestions}</h2></legend>
            {!open.length && state !== "ready" && <p className="quiet">{copy.waiting}</p>}
            {open.length > 0 && lang !== "en" && <p className="quiet">{copy.asWritten}</p>}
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
            {open.length ? <>{comment}{send}</> : <details><summary>{copy.addComment}</summary>{comment}{send}</details>}
          </fieldset>
        </form>
      )}
      {asking && understood}
      {!closed && state === "ready" && something && (
        <form onSubmit={(event) => { event.preventDefault(); onSign(); }}>
          <h2>{copy.signOffHeading}</h2>
          <p>{copy.signOffMeaning}</p>
          <label>{copy.yourName}
            <input autoComplete="name" maxLength={LIMITS.name} value={name} onChange={(e) => onName(e.target.value)} />
          </label>
          <Button variant="primary" type="submit" disabled={busy || !name.trim()}>{copy.signOffButton}</Button>
        </form>
      )}
      {!closed && asking && <p className="quiet">{copy.signOffLater}</p>}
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
  const [held, setHeld] = useState(false);
  // Read by the background check, which must see what is on screen when its answer arrives.
  const now = useRef({ view, draft, name, busy });
  now.current = { view, draft, name, busy };
  const turn = useRef(0);
  const load = useCallback(async () => {
    turn.current++;
    setProblemStatus(null);
    try {
      setView(await api.client(link.id, link.key));
      setHeld(false);
    } catch (error) { fail(error); }
  }, [api, link.id, link.key, fail]);
  const touch = useLive(!!view && goneStatus === null, async () => {
    const before = turn.current;
    let next: ClientView;
    try {
      next = await api.client(link.id, link.key);
    } catch (error) {
      if (error instanceof LoopError && [403, 404, 410].includes(error.status)) fail(error);
      throw error;
    }
    const { view: shown, draft: typed, name: signing, busy: sending } = now.current;
    if (!shown || sending || turn.current !== before) return false;
    setProblemStatus(null);
    const same = JSON.stringify(next) === JSON.stringify(shown);
    const hold = !same && wouldDropTyping(shown, next, typed, signing);
    setHeld(hold);
    if (same || hold) return false;
    setView(next);
    return true;
  });
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { if (noticeKind) top.current?.focus(); }, [noticeKind]);

  async function send(request: () => Promise<ClientView>, done: "sent" | "signed", sent: boolean) {
    turn.current++;
    touch();
    setBusy(true);
    setProblemStatus(null);
    setNoticeKind(null);
    try {
      setView(await request());
      setHeld(false);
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
  const message = held ? heldText[lang] : notice;

  if (goneStatus !== null) return <p role="alert">{clientProblemText(goneStatus, lang)}</p>;
  if (!view) return problem
    ? <><p role="alert" className="error">{problem}</p><Button variant="primary" onClick={() => void load()}>{copy.tryAgain}</Button></>
    : <p role="status">{copy.loading}</p>;
  return (
    <div ref={top} tabIndex={-1}>
      <ClientForm view={view} draft={draft} name={name} busy={busy} problem={problem} notice={message} lang={lang}
        onDraft={setDraft} onName={setName} onRefresh={() => { touch(); void load(); }}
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
