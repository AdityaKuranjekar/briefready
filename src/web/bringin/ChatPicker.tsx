import { useState } from "react";
import { Button } from "../Buttons";
import { MESSAGE_LIMIT } from "../state";
import { pickChatMessages, type ChatExport } from "./whatsapp";
import "./bringin.css";

export interface ChatPickerProps {
  chat: ChatExport;
  limit?: number;
  now?: number;
  onUse: (text: string) => void;
  onCancel: () => void;
}

const DAY_PRESETS = [
  { label: "All", value: null },
  { label: "7 days", value: 7 },
  { label: "14 days", value: 14 },
  { label: "30 days", value: 30 },
] as const;

export function ChatPicker({ chat, limit = MESSAGE_LIMIT, now, onUse, onCancel }: ChatPickerProps) {
  const [selected, setSelected] = useState<string[]>(() => [...chat.speakers]);
  const [days, setDays] = useState<number | null>(null);

  const picked = pickChatMessages(chat, { speakers: selected, days, limit, now });

  function toggleSpeaker(name: string) {
    setSelected((prev) => (prev.includes(name) ? prev.filter((item) => item !== name) : [...prev, name]));
  }

  return (
    <section className="bi-picker" role="region" aria-label="Choose chat messages">
      <div className="bi-head">
        <h2>Choose messages to use</h2>
        <p className="quiet">
          {picked.used > 0 ? `${picked.used} of ${picked.total} messages ready.` : "No messages match your selection."}
        </p>
      </div>

      <fieldset className="bi-group">
        <legend>People</legend>
        <div className="bi-checks">
          {chat.speakers.map((speaker) => (
            <label key={speaker} className="bi-check">
              <input
                type="checkbox"
                checked={selected.includes(speaker)}
                onChange={() => toggleSpeaker(speaker)}
              />
              <span>{speaker}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="bi-days">
        <span className="bi-label">Recent days</span>
        <div className="bi-pills" role="group" aria-label="Recent days">
          {DAY_PRESETS.map((preset) => (
            <Button
              key={preset.label}
              className={"line" + (days === preset.value ? " bi-on" : "")}
              aria-pressed={days === preset.value}
              onClick={() => setDays(preset.value)}
            >
              {preset.label}
            </Button>
          ))}
        </div>
        <label className="bi-custom-days">
          <span>Days</span>
          <input
            type="number"
            min={1}
            max={3650}
            placeholder="All"
            value={days ?? ""}
            onChange={(event) => {
              const num = Number(event.target.value);
              setDays(Number.isFinite(num) && num > 0 ? Math.floor(num) : null);
            }}
          />
        </label>
      </div>

      {picked.trimmed && (
        <p className="bi-note" role="status">
          Only the newest messages fit the {limit.toLocaleString("en-US")}-character limit. We left out the older ones.
        </p>
      )}

      {chat.droppedMedia > 0 && (
        <p className="quiet">
          {chat.droppedMedia === 1 ? "We left out 1 photo or attachment." : `We left out ${chat.droppedMedia} photos or attachments.`}
        </p>
      )}

      <div className="bi-preview" role="region" aria-label="Message preview" tabIndex={0}>
        {picked.text || "Tick at least one person or widen the date range."}
      </div>

      <div className="bi-actions">
        <Button variant="primary" disabled={!picked.text} onClick={() => onUse(picked.text)}>
          Use these messages
        </Button>
        <Button className="txt" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </section>
  );
}
