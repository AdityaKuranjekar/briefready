import type { Snapshot } from "../../loop/types";
import { CLIENT_COPY, type ClientLang, clientKeptText, formatClientDay } from "../i18n/client";

export const statusWords = CLIENT_COPY.en.status;

export const day = (at: number, lang: ClientLang = "en") => formatClientDay(at, lang);

export const kept = (until?: number, lang: ClientLang = "en") => clientKeptText(lang, until);

export function Points({ points, lang = "en" }: { points: Snapshot["points"]; lang?: ClientLang }) {
  const copy = CLIENT_COPY[lang];
  if (!points.length) return <p className="quiet">{copy.noPointsYet}</p>;
  return (
    <ul className="loop-list loop-points">
      {points.map((point) => (
        <li key={point.id}>
          <span className={"loop-status loop-" + point.status}>{copy.status[point.status]}</span>
          <strong>{point.title}</strong>
          {point.quote ? <q>{point.quote}</q> : <span className="quiet">{copy.notInMessage}</span>}
        </li>
      ))}
    </ul>
  );
}
