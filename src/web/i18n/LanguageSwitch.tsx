import { type RefObject, useCallback, useEffect, useState } from "react";
import { Button } from "../Buttons";
import { CLIENT_COPY, type ClientLang, loadClientLang, saveClientLang } from "./client";
import "./i18n.css";

const CHOICES: readonly { code: ClientLang; label: string }[] = [
  { code: "en", label: "English" },
  { code: "hi", label: "हिन्दी" },
];

export function useClientLang(initial?: ClientLang): [ClientLang, (next: ClientLang) => void] {
  const [lang, setLangState] = useState<ClientLang>(() => initial ?? loadClientLang());
  const setLang = useCallback((next: ClientLang) => {
    saveClientLang(next);
    setLangState(next);
  }, []);
  return [lang, setLang];
}

export interface LanguageSwitchProps {
  lang: ClientLang;
  onChange(lang: ClientLang): void;
  targetRef?: RefObject<HTMLElement | null>;
}

export function LanguageSwitch({ lang, onChange, targetRef }: LanguageSwitchProps) {
  useEffect(() => {
    if (targetRef?.current) targetRef.current.lang = lang;
  }, [lang, targetRef]);

  function choose(next: ClientLang) {
    saveClientLang(next);
    if (targetRef?.current) targetRef.current.lang = next;
    onChange(next);
  }

  return (
    <div className="lang-switch" role="group" aria-label={CLIENT_COPY[lang].switcherLabel}>
      {CHOICES.map((choice) => (
        <Button
          key={choice.code}
          className="lang-btn"
          lang={choice.code}
          aria-pressed={lang === choice.code}
          onClick={() => choose(choice.code)}
        >
          {choice.label}
        </Button>
      ))}
    </div>
  );
}
