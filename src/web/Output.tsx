import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import type { Brief } from "../engine/types";
import { briefText, checklistText, replyText, unsupportedFacts } from "../reply";
import { Button } from "./Buttons";
import { Tabs } from "./Tabs";
import type { Action, State } from "./state";

const tabs = ["Reply", "Brief", "Checklist"] as const;
const usePhone = () => {
  const [phone, setPhone] = useState(() => typeof window !== "undefined" && matchMedia("(max-width: 759px)").matches);
  useEffect(() => {
    const query = matchMedia("(max-width: 759px)");
    const update = () => setPhone(query.matches);
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return phone;
};

function changedLines(previous: string, current: string) {
  const counts = new Map<string, number>();
  for (const line of previous.split("\n")) counts.set(line, (counts.get(line) ?? 0) + 1);
  return current.split("\n").map((line, index) => {
    const count = counts.get(line) ?? 0;
    if (count) counts.set(line, count - 1);
    return line && !count ? index : -1;
  }).filter((index) => index >= 0);
}

export function Output({ brief, draft, stale, answers, dispatch, onCopy, onCopyError, mobileOpen, setMobileOpen, dot }: {
  brief: Brief; draft: State["draft"]; stale: boolean; answers: State["answers"];
  dispatch: (action: Action) => void; onCopy: () => void; onCopyError: () => void; mobileOpen: boolean;
  setMobileOpen: (open: boolean) => void; dot: ReactNode;
}) {
  const [tab, setTab] = useState<typeof tabs[number]>("Reply");
  const [copy, setCopy] = useState<"copied" | "manual" | null>(null);
  const [replace, setReplace] = useState(false);
  const [flash, setFlash] = useState<{ value: string; lines: number[] } | null>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const mirror = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const copyAttempt = useRef(0);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const phone = usePhone();
  const generatedReply = replyText(brief);
  const previousReply = useRef(generatedReply);
  const saved = tab === "Reply" ? draft.reply : draft.documents?.[tab] ?? null;
  const value = saved ?? (tab === "Reply" ? generatedReply
    : tab === "Brief" ? briefText(brief).replace(/^Confirmed$/m, "Clear") : checklistText(brief));
  const unsupported = tab === "Reply" && draft.reply !== null
    ? unsupportedFacts({ ...brief, recordedAnswers: Object.values(answers) }, draft.reply) : [];
  const lastCopy = useRef<{ tab: typeof tab; value: string } | null>(null);
  const status = lastCopy.current?.tab === tab && lastCopy.current.value === value ? copy : null;

  useLayoutEffect(() => {
    const panel = dialog.current;
    if (!panel) {
      if (mobileOpen) setMobileOpen(false);
      return;
    }
    if (mobileOpen && !panel.open) panel.showModal();
    if (!mobileOpen && panel.open) {
      panel.close();
      opener.current?.focus();
    }
  }, [mobileOpen, phone, setMobileOpen]);

  useLayoutEffect(() => {
    const before = previousReply.current;
    previousReply.current = generatedReply;
    if (before === generatedReply || draft.reply !== null || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    setFlash({ value: generatedReply, lines: changedLines(before, generatedReply) });
    const timer = setTimeout(() => setFlash(null), 950);
    return () => clearTimeout(timer);
  }, [generatedReply, draft.reply]);

  useEffect(() => () => {
    clearTimeout(copyTimer.current);
    copyAttempt.current++;
  }, []);

  function syncScroll() {
    if (mirror.current && field.current) {
      mirror.current.scrollTop = field.current.scrollTop;
      mirror.current.scrollLeft = field.current.scrollLeft;
    }
  }
  useLayoutEffect(syncScroll, [tab, value, flash]);

  function switchTab(next: typeof tab) {
    if (next === tab) return;
    copyAttempt.current++;
    setCopy(null);
    setReplace(false);
    setTab(next);
  }
  function edit(text: string | null) {
    copyAttempt.current++;
    setCopy(null);
    setFlash(null);
    dispatch(tab === "Reply" ? { type: "reply", value: text } : { type: "document", name: tab, value: text });
  }
  async function copyText() {
    const attempt = ++copyAttempt.current;
    const button = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const textarea = field.current;
    lastCopy.current = { tab, value };
    function copied() {
      if (attempt !== copyAttempt.current) return;
      setCopy("copied");
      onCopy();
      clearTimeout(copyTimer.current);
      copyTimer.current = setTimeout(() => setCopy(null), 2000);
    }
    try {
      await navigator.clipboard.writeText(value);
      copied();
    } catch {
      if (attempt !== copyAttempt.current || !textarea?.isConnected || textarea.value !== value) return;
      textarea.focus();
      textarea.select();
      try {
        if (document.execCommand("copy")) {
          button?.focus();
          copied();
          return;
        }
      } catch { /* The text stays selected for manual copying. */ }
      setCopy("manual");
      onCopyError();
    }
  }

  const content = <>
    <div className="output-bar">
      <Tabs id="output" label="Output" values={tabs} value={tab} onChange={switchTab} />
      <Button variant="primary" className={status === "manual" ? "failed copy" : "copy"}
        onClick={copyText} aria-label={status === "copied" ? "Copied" : "Copy " + tab.toLowerCase()}>
        {status === "copied" ? <><svg aria-hidden="true" width="17" height="17" viewBox="0 0 18 18" fill="none">
          <path d="m3 9 4 4 8-8" stroke="currentColor" strokeWidth="2" /></svg>Copied</> : "Copy"}
      </Button>
    </div>
    <div role="tabpanel" id="output-panel" aria-labelledby={"output-tab-" + tab}>
      {saved !== null && <>
        <div className="edit-notice">
          <p className="fine">{tab === "Reply" && stale ? "Your brief changed after you edited this reply." : "Your edits are saved here."}</p>
          <Button aria-expanded={replace} onClick={() => setReplace(!replace)}>
            {"Use the suggested " + tab.toLowerCase()}
          </Button>
        </div>
        {replace && <div className="reply-note">
          <p>{"Replace your edits with the latest suggested " + tab.toLowerCase() + "?"}</p>
          <div className="actions"><Button variant="choice" onClick={() => {
            edit(null);
            setReplace(false);
            field.current?.focus();
          }}>{"Replace my " + tab.toLowerCase()}</Button>
            <Button onClick={() => {
              setReplace(false);
              field.current?.focus();
            }}>Keep my edits</Button></div>
        </div>}
        {unsupported.map((fact) => <p key={fact} className="fine">Check before you send: {fact} is not in their message or answers.</p>)}
      </>}
      <div className="output-editor">
        {tab === "Reply" && flash?.value === value && flash.lines.length > 0 && <div className="output-mirror" ref={mirror} aria-hidden="true">
          {value.split("\n").map((line, index) => <div key={index}><span className={flash.lines.includes(index) ? "changed-line" : ""}>{line || "\u00a0"}</span></div>)}
        </div>}
        <textarea ref={field} aria-label={tab === "Reply" ? "Your reply, editable" : tab} rows={13}
          value={value} onScroll={syncScroll} onChange={(event) => edit(event.target.value)} />
      </div>
    </div>
    {brief.items.some((item) => item.type === "deadline" && item.origin === "client" &&
      (item.evidence.length || item.answers?.length)) &&
      <p className="fine date-wish">Their wish, not your promise</p>}
    <div className="copy-status" role="status">{status === "copied" ? tab + " copied." : status === "manual"
      ? "Couldn't copy automatically. The text is selected for your device’s copy command." : ""}</div>
    {status === "manual" && <Button onClick={copyText}>Try again</Button>}
  </>;

  return phone ? <>
    <div className="reply-dock"><Button ref={opener} variant="primary" aria-haspopup="dialog"
      onClick={() => {
        switchTab("Reply");
        setMobileOpen(true);
      }}>Open reply</Button></div>
    <dialog id="output" className="output reply-dialog" ref={dialog} aria-label="You reply" onCancel={(event) => {
      event.preventDefault();
      setMobileOpen(false);
    }}>
      <div className="dialog-head"><h2>Your reply</h2><Button onClick={() => setMobileOpen(false)}>Close reply</Button></div>
      {content}{mobileOpen && dot}
    </dialog>
  </> : <section id="output" className="output" aria-label="You reply">{content}</section>;
}
