import { Suspense, useEffect, useRef, useState } from "react";
import { later } from "../later";
import type { FormEvent, KeyboardEvent } from "react";
import { Button } from "../Buttons";
import { close, hero as copy, result } from "../copy";
import { ChatPicker, Dictate, appendDictated, type ChatExport } from "../bringin";
import { MESSAGE_LIMIT } from "../state";
import { still } from "./motion";
import { pastedImages, splitFiles } from "../media/boxes";

const Screens = later(() => import("../media/Screens").then((part) => part.Screens));

export interface PasteProps {
  message: string; error: { text: string; retry?: boolean } | null; file: string; fileBusy: boolean;
  fileError: string; notice: string; undo?: () => void;
  onRead: (event?: FormEvent<HTMLFormElement>) => void;
  onChange: (value: string) => void; onExample: (value: string) => void;
  onFile: (file: File) => void; onRemoveFile: () => void;
  /** Pictures dropped on the page, waiting for the screenshot panel. */
  images?: File[]; onImagesTaken?: () => void;
  chat?: ChatExport | null; onChatDone: () => void; onSettings: () => void; onGuide: () => void;
}

const Arrow = () => <svg className="h-arrow" viewBox="0 0 20 20" aria-hidden="true"><path d="M3 10h13M11 5l5 5-5 5" /></svg>;

/** Enter reads the message on a keyboard. Shift+Enter makes a new line, and so does Enter on a touch screen. */
export function enter(event: KeyboardEvent<HTMLTextAreaElement>, busy: boolean) {
  if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
  if (!event.ctrlKey && !event.metaKey && matchMedia("(pointer: coarse)").matches) return;
  event.preventDefault();
  const form = event.currentTarget.form!;
  if (busy || !event.currentTarget.value.trim()) return;
  const button = form.querySelector<HTMLButtonElement>('button[type="submit"]')!;
  if (!still()) button.animate([{ transform: "scale(.97)" }, { transform: "none" }], 120);
  form.requestSubmit();
}

export function ReadButton({ disabled, busy }: { disabled: boolean; busy?: boolean }) {
  return <Button variant="primary" type="submit" className={busy ? "h-busy" : ""} disabled={disabled}>{copy.submit}<Arrow /></Button>;
}

/** The site says what to do next. It only speaks when what it can say changes, never on each key press. */
function talk(message: string, fileBusy: boolean) {
  if (fileBusy) return copy.talk.reading;
  if (!message.trim()) return copy.talk.empty;
  // The same floor the app uses before it will read a message.
  if ((message.match(/\p{L}/gu)?.length ?? 0) < 25) return copy.talk.tooShort;
  return message.length < 60 ? copy.talk.short : copy.talk.present;
}

export function PasteBox({ message, error, file, fileBusy, fileError, notice, undo, dropping, onRead, onChange, onFile, onRemoveFile, chat, onChatDone, images, onImagesTaken }: PasteProps & { dropping: boolean }) {
  const picker = useRef<HTMLInputElement>(null);
  const tooLong = message.length > MESSAGE_LIMIT;
  const says = dropping ? copy.talk.drop : talk(message, fileBusy);
  // The message that was just sent. A refusal brings an error, which ends the busy look.
  const [shots, setShots] = useState(false);
  const [sent, setSent] = useState<string | null>(null);
  const [incoming, setIncoming] = useState<File[]>();
  const show = (pictures: File[]) => { setIncoming(pictures); setShots(true); };
  // biome-ignore lint/correctness/useExhaustiveDependencies: only new pictures should run this.
  useEffect(() => {
    if (!images?.length) return;
    show(images);
    onImagesTaken?.();
  }, [images]);
  return <div className="h-paste">
    {(notice || undo) && <div className="draft-notice"><span role="status">{notice}</span>
      {undo && <Button id="undo" className="txt" onClick={undo} disabled={fileBusy}>{result.undo}</Button>}
    </div>}
    <p className="h-talk" aria-live="polite"><span key={says}>{says}</span></p>
    <form data-clarity-mask="true" onSubmit={(event) => { setSent(message); onRead(event); }} className="paste">
      <textarea id="message" rows={2} value={message} readOnly={fileBusy} aria-label={copy.field} placeholder={copy.placeholder}
        aria-invalid={Boolean(error || tooLong)} aria-describedby={error ? "message-error" : tooLong ? "message-count" : undefined}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => enter(event, fileBusy)}
        onPaste={(event) => {
          const pictures = fileBusy ? [] : pastedImages(event.clipboardData);
          if (!pictures.length) return;
          event.preventDefault();
          show(pictures);
        }} />
      <div className="paste-actions">
        {file ? <span className="file-chip"><span title={file}>{file}</span>
          <Button className="txt" aria-label={copy.removeFile} disabled={fileBusy} onClick={onRemoveFile}>{copy.remove}</Button>
        </span> : <Button className={"txt" + (fileBusy ? " h-busy" : "")} disabled={fileBusy} onClick={() => picker.current?.click()}>
          {fileBusy ? copy.opening : copy.addFile}</Button>}
        <Button className="txt" disabled={fileBusy} aria-haspopup="dialog" onClick={() => setShots(true)}>{copy.addScreens}</Button>
        <Dictate disabled={fileBusy} onText={(spoken) => onChange(appendDictated(message, spoken))} />
        <span className="h-send"><span className="h-hint">{copy.orEnter}</span><ReadButton disabled={fileBusy} busy={sent === message && !error} /></span>
      </div>
      {/* The short truth sits by the button, and the whole note opens in place. */}
      <details className="h-safe">
        <summary><span>{copy.safe} <u>{copy.safeMore}</u></span></summary>
        {close.privacyText.map((line) => <p key={line}>{line}</p>)}
      </details>
      <input type="file" ref={picker} hidden multiple accept=".docx,.doc,.pdf,.txt,.zip,.eml,.png,.jpg,.jpeg,.webp" onChange={(event) => {
        const { images: pictures, others } = splitFiles(event.target.files ?? []);
        event.target.value = "";
        if (pictures.length) show(pictures);
        if (others[0]) onFile(others[0]);
      }} />
    </form>
    {chat && <ChatPicker chat={chat} onUse={(text) => { onChange(text); onChatDone(); }} onCancel={onChatDone} />}
    {/* A pop-up, because the page behind moves on to its next scene when it is scrolled. */}
    {shots && <dialog className="media-pop" aria-label="Read text from pictures" ref={(pop) => { if (pop && !pop.open) pop.showModal(); }}
      onClose={() => setShots(false)}
      onPaste={(event) => { const pictures = pastedImages(event.clipboardData); if (pictures.length) show(pictures); }}>
      <Suspense fallback={null}><Screens onClose={() => setShots(false)} disabled={fileBusy} incoming={incoming} onTaken={() => setIncoming(undefined)} onText={(text) => { onChange(message ? message + "\n\n" + text : text); setShots(false); }} /></Suspense>
    </dialog>}
    {error && <p id="message-error" className="error" role="alert">{error.text}</p>}
    {error?.retry && <Button className="txt" onClick={() => onRead()}>{copy.tryAgain}</Button>}
    {fileError && <div className="file-error"><p className="error" role="alert">{fileError}</p>
      <Button className="txt" onClick={() => picker.current?.click()}>{copy.tryAgain}</Button>
    </div>}
    {message.length >= 5400 && <p id="message-count" className={tooLong ? "error" : "quiet"}>
      {copy.count(message.length.toLocaleString("en-US"))}{tooLong && copy.shorten}
    </p>}
  </div>;
}
