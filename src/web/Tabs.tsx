import { useRef } from "react";
import type { KeyboardEvent } from "react";
import { Button } from "./Buttons";

export function Tabs<T extends string>({ id, label, values, value, onChange, name, accessibleName }: {
  id: string; label: string; values: readonly T[]; value: T;
  onChange: (value: T) => void; name?: (value: T, index: number) => string;
  accessibleName?: (value: T, index: number) => string;
}) {
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  function navigate(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let next: number;
    switch (event.key) {
      case "ArrowRight": next = (index + 1) % values.length; break;
      case "ArrowLeft": next = (index + values.length - 1) % values.length; break;
      case "Home": next = 0; break;
      case "End": next = values.length - 1; break;
      default: return;
    }
    event.preventDefault();
    onChange(values[next]!);
    buttons.current[next]?.focus();
  }
  return <div className="tabs" role="tablist" aria-label={label}>
    {values.map((item, index) => <Button key={item} id={id + "-tab-" + item} role="tab"
      aria-label={accessibleName?.(item, index)}
      ref={(node) => { buttons.current[index] = node; }} aria-selected={value === item}
      aria-controls={id + "-panel"} tabIndex={value === item ? 0 : -1}
      onClick={() => onChange(item)} onKeyDown={(event) => navigate(event, index)}>
      {name ? name(item, index) : item}
    </Button>)}
  </div>;
}
