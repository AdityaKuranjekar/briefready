import { useEffect, useRef, useState } from "react";
import type { DragEvent } from "react";
import { Edge } from "./home/Edge";
import { End } from "./home/End";
import type { Picks } from "./home/graph";
import { Hood } from "./home/Hood";
import { Jobs } from "./home/Jobs";
import { Money } from "./home/Money";
import type { PasteProps } from "./home/PasteBox";
import { Reply } from "./home/Reply";
import { Start } from "./home/Start";
import { StoryContext, useClock } from "./home/useStory";
import { trades, type Trade } from "./trades";
import { splitFiles } from "./media/boxes";
import "./home/world.css";
import "./home/home.css";
import "./home/scenes.css";
import "./home/later.css";

const NONE: Picks = [null, null, null];
const names = Object.keys(trades) as Trade[];
/** The first visit paints over the words already in index.html. Only a return fades in. */
let visited = false;
const files = (event: DragEvent) => event.dataTransfer.types.includes("Files");

/** One story told by one client message, on a stage that stays put while scrolling moves it along. */
export function Home(props: PasteProps) {
  const track = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const clock = useClock(track, stage);
  const [picked, setPicked] = useState<Trade>("Logo");
  const [answered, setAnswered] = useState<{ trade: Trade; picks: Picks }>({ trade: "Logo", picks: NONE });
  const example = names.find((name) => trades[name].message === props.message);
  const trade = example ?? picked;
  const picks = answered.trade === trade ? answered.picks : NONE;
  const answer = (phrase: number, reading: number) => setAnswered((before) => ({
    trade, picks: (before.trade === trade ? before.picks : NONE).map((pick, i) => i === phrase ? reading : pick),
  }));
  const own = Boolean(props.message.trim()) && !example;
  const [back] = useState(() => visited);
  useEffect(() => { visited = true; }, []);
  const [dropping, setDropping] = useState(false);
  const [images, setImages] = useState<File[]>();
  // A file dropped anywhere on the page is read, instead of the browser leaving the page to open it.
  const over = (event: DragEvent) => {
    if (!files(event)) return;
    event.preventDefault();
    setDropping(true);
  };
  const drop = (event: DragEvent) => {
    if (!files(event)) return;
    event.preventDefault();
    setDropping(false);
    const { images: pictures, others } = splitFiles(event.dataTransfer.files);
    if ((!pictures.length && !others.length) || props.fileBusy) return;
    clock.goTo(0);
    if (pictures.length) setImages(pictures);
    if (others[0]) props.onFile(others[0]);
  };

  /** A point of an element on the stage, for a circle to open from. */
  const from = (selector: string, x = .5, y = .5) => (): [number, number] => {
    const box = stage.current!.getBoundingClientRect(), at = stage.current!.querySelector(selector)?.getBoundingClientRect();
    return at ? [(at.left + at.width * x - box.left) / box.width, (at.top + at.height * y - box.top) / box.height] : [.5, .5];
  };

  return <StoryContext.Provider value={clock}>
    <main id="home" className={back ? "home back" : "home"} data-drop={dropping || undefined} onDragOver={over} onDrop={drop}
      onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDropping(false); }}>
      <div className="h-track" ref={track}>
        <div className="h-stage" ref={stage}>
          <Start {...props} images={images} onImagesTaken={() => setImages(undefined)} trade={trade} own={own} dropping={dropping} onTrade={setPicked} />
          <Jobs trade={trade} picks={picks} centre={from("#h-card")} onPick={answer} />
          <Reply trade={trade} picks={picks} centre={from(".h-count b")} />
          <Hood trade={trade} centre={from(".h-letter")} />
          <Money centre={from(".h-sheet.on")} />
          <End {...props} centre={from(".h-rows")} />
          <Edge />
        </div>
      </div>
    </main>
  </StoryContext.Provider>;
}
