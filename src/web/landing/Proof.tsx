import { useEffect, useRef, useState } from "react";
import { lines, pieces } from "./example";

const names = { confirmed: "Confirmed", unclear: "Unclear", missing: "Missing" };

export function Bubble({ hot, onHot, shown = () => true }: { hot?: string | null; onHot?: (id: string | null) => void; shown?: (id: string) => boolean }) {
  return <p className="l-bubble">{pieces.map((piece, i) => {
    if (!piece.id || !shown(piece.id)) return <span key={i}>{piece.text}</span>;
    const id = piece.id, label = lines.find((line) => line.id === id)!.label;
    if (!onHot) return <mark key={i} data-label={label}>{piece.text}</mark>;
    return <button key={i} type="button" className="l-word" data-id={id} data-label={label} aria-pressed={hot === id}
      onPointerEnter={() => onHot(id)} onFocus={() => onHot(id)} onClick={() => onHot(id)}>{piece.text}</button>;
  })}</p>;
}

/** Their words on the left, the brief on the right, and a thread from each quote to its line. */
export function Proof() {
  const box = useRef<HTMLDivElement>(null);
  const [hot, setHot] = useState<string | null>("client-1");
  const [threads, setThreads] = useState<{ id: string; label: string; d: string }[]>([]);
  useEffect(() => {
    const measure = () => {
      const home = box.current!.getBoundingClientRect();
      setThreads([...box.current!.querySelectorAll<HTMLElement>(".l-word")].map((word) => {
        const id = word.dataset.id!, from = word.getClientRects()[0]!, to = box.current!.querySelector(`[data-line="${id}"]`)!.getBoundingClientRect();
        const x1 = from.left + from.width / 2 - home.left, y1 = from.bottom - home.top, x2 = to.left - home.left, y2 = to.top + to.height / 2 - home.top;
        const across = x2 > x1 + 40;
        return { id, label: word.dataset.label!, d: across
          ? `M${x1} ${y1} C${x1} ${y1 + 46} ${x2 - 90} ${y2} ${x2} ${y2}`
          : `M${x1} ${y1} C${x1} ${y1 + 60} ${x2 - 14} ${y2 - 60} ${x2} ${y2}` };
      }));
    };
    const watch = new ResizeObserver(measure);
    watch.observe(box.current!);
    void document.fonts?.ready.then(() => box.current && measure());
    return () => watch.disconnect();
  }, []);
  return <figure className="l-proof" ref={box}>
    <div className="l-phone">
      <figcaption>Example client message</figcaption>
      <Bubble hot={hot} onHot={setHot} />
    </div>
    <svg className="l-threads" aria-hidden="true">{threads.map((thread, i) =>
      <path key={i} d={thread.d} pathLength={1} data-label={thread.label} data-hot={hot === thread.id || undefined} />)}</svg>
    <div className="l-sheet">
      <h2>Website for a bakery</h2>
      <p className="l-verdict">Don’t price this yet. Ask first.</p>
      <ul>{lines.map((line) => <li key={line.id} data-line={line.id} data-hot={hot === line.id || undefined} onPointerEnter={() => setHot(line.id)}>
        <span className="l-tag" data-label={line.label}>{names[line.label]}</span>
        <span><b>{line.title}</b>{line.ask && <small>{line.ask}</small>}</span>
      </li>)}</ul>
    </div>
  </figure>;
}
