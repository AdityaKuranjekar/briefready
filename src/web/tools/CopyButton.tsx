import { useState } from "react";
import { Button } from "../Buttons";

export function CopyButton({ text, label }: { text: string; label: string }) {
  const [said, setSaid] = useState("");
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setSaid("Copied");
    } catch {
      setSaid("Could not copy. Select the text instead.");
    }
  }
  return <span className="tools-copy">
    <Button className="line" onClick={() => void copy()}>{label}</Button>
    <span role="status">{said}</span>
  </span>;
}
