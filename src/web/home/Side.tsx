import { useEffect, useMemo, useRef, useState } from "react";
import { buildBrief } from "../../engine/buildBrief";
import { extractWithRules } from "../../extract/rules";
import { displayLabel, rowTitle } from "../../reply";
import { hero as copy, side } from "../copy";
import { trades, type Trade } from "../trades";
import { Message } from "./Message";
import { still } from "./motion";
import { smooth } from "./timeline";
import { usePaint } from "./useStory";
import "./side.css";

interface Row { id: string; tag: string; label: string; title: string; note?: string; phrase: number }

/** The brief our own rules make from the example, so the picture is what the tool really says. */
function briefRows(trade: Trade): Row[] {
  const { message, words } = trades[trade];
  const brief = buildBrief(message, extractWithRules(message));
  const asked = [...brief.questions, ...brief.laterQuestions];
  const used = new Set<number>();
  return brief.items.map((item) => {
    const quotes = item.evidence.map(({ quote }) => quote.toLowerCase());
    const phrase = words.findIndex(({ text }, i) => !used.has(i) && quotes.some((quote) => quote.includes(text.toLowerCase()) || text.toLowerCase().includes(quote)));
    if (phrase >= 0) used.add(phrase);
    const label = displayLabel(item);
    return { id: item.id, tag: side.tags[label], label, title: rowTitle(item), note: asked.find(({ itemIds }) => itemIds.includes(item.id))?.question, phrase };
  }).sort((a, b) => (a.phrase < 0 ? 9 : a.phrase) - (b.phrase < 0 ? 9 : b.phrase)).slice(0, 5);
}

/** What each open phrase could mean. */
const readingRows = (trade: Trade): Row[] => trades[trade].words.map(({ text, readings }, phrase) =>
  ({ id: text, tag: "“" + text + "”", label: "c" + phrase, title: "", note: readings.map((one, i) => i ? (i === 2 ? "or " : "") + one.charAt(0).toLowerCase() + one.slice(1) : one).join(", "), phrase }));

/** Right of the paste box: the example message on top, and what it turns into below, joined by a line from each phrase. */
export function Side({ trade }: { trade: Trade }) {
  const readings = useMemo(() => new URLSearchParams(location.search).get("hero") === "2", []);
  const rows = useMemo(() => (readings ? readingRows : briefRows)(trade), [readings, trade]);
  const joined = useMemo(() => rows.flatMap(({ phrase }) => phrase >= 0 ? [phrase] : []), [rows]);
  const root = useRef<HTMLDivElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const [lines, setLines] = useState<{ phrase: number; d: string }[]>([]);
  const [hot, setHot] = useState(0);

  useEffect(() => {
    const measure = () => {
      const box = root.current;
      if (!box || !joined.length || getComputedStyle(sheet.current!).display === "none") return setLines([]);
      // The page may be part way through its opening move, so places come from the layout and not from the screen.
      const place = (part: HTMLElement) => {
        let x = 0, y = 0;
        for (let at: HTMLElement | null = part; at && at !== box; at = at.offsetParent as HTMLElement | null) { x += at.offsetLeft; y += at.offsetTop; }
        return { x, y, w: part.offsetWidth, h: part.offsetHeight };
      };
      const left = place(sheet.current!).x;
      setLines([...box.querySelectorAll<HTMLElement>("[data-join]")].flatMap((row) => {
        const phrase = Number(row.dataset.join), word = box.querySelector<HTMLElement>("#h-card .h-phrase.c" + phrase);
        if (!word) return [];
        const from = place(word), to = place(row);
        const x1 = from.x + from.w / 2, y1 = from.y + from.h + 2, y2 = to.y + to.h / 2, out = left - 30 - phrase * 13;
        return [{ phrase, d: `M${x1} ${y1} C${x1} ${y1 + 58} ${out} ${y1 + 22} ${out} ${y1 + 92} L${out} ${y2 - 20} Q${out} ${y2} ${out + 20} ${y2} L${left} ${y2}` }];
      }));
    };
    const watch = new ResizeObserver(measure);
    watch.observe(root.current!);
    watch.observe(sheet.current!);
    void document.fonts?.ready.then(measure);
    return () => watch.disconnect();
  }, [joined]);

  // One phrase at a time is picked out, slowly, until a pointer chooses one.
  const held = useRef(false);
  useEffect(() => {
    setHot(joined[0] ?? -1);
    if (still() || joined.length < 2) return;
    let at = 0;
    const timer = setInterval(() => {
      if (held.current || scrollY > innerHeight * .5 || document.hidden) return;
      at = (at + 1) % joined.length;
      setHot(joined[at]!);
    }, 2600);
    return () => clearInterval(timer);
  }, [joined]);

  usePaint((at) => {
    if (at > 1 || !sheet.current) return;
    const gone = still() ? 0 : smooth(at, .02, .6);
    sheet.current.style.transform = gone ? `translateY(${gone * -70}px)` : "";
    root.current!.style.setProperty("--gone", String(gone));
  });

  return <div className="h-show" ref={root} data-hot={hot} onPointerLeave={() => { held.current = false; }}>
    <div className="h-card" id="h-card">
      <span className="h-from">{copy.from}</span>
      <Message key={trade} trade={trade} className="h-quote lights" active={hot} />
    </div>
    <svg className="h-joins" aria-hidden="true" key={trade}>{lines.map(({ phrase, d }) =>
      <path key={phrase} d={d} pathLength={1} className={"c" + phrase} data-hot={hot === phrase || undefined} />)}</svg>
    <div className="h-sheet-one" ref={sheet} key={trade + "sheet"}>
      <p className="h-sheet-title">{readings ? side.readings : side.brief}</p>
      <p className="h-sheet-note">{readings ? side.readingsNote : side.briefNote}</p>
      <ul>{rows.map((row, i) => <li key={row.id} data-join={row.phrase >= 0 ? row.phrase : undefined} data-hot={(row.phrase >= 0 && row.phrase === hot) || undefined}
        className={row.phrase >= 0 ? "c" + row.phrase : ""} style={{ animationDelay: 160 + i * 90 + "ms" }}
        onPointerEnter={() => { if (row.phrase >= 0) { held.current = true; setHot(row.phrase); } }}>
        <span className="h-tag" data-label={row.label}>{row.tag}</span>
        <span className="h-line">{row.title && <b>{row.title}</b>}{row.note && <small>{row.note}</small>}</span>
      </li>)}</ul>
    </div>
  </div>;
}
