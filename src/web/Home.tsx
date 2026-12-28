import { useRef, useState } from "react";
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
import "./home/world.css";
import "./home/home.css";
import "./home/scenes.css";
import "./home/later.css";

const NONE: Picks = [null, null, null];
const names = Object.keys(trades) as Trade[];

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

  /** A point of an element on the stage, for a circle to open from. */
  const from = (selector: string, x = .5, y = .5) => (): [number, number] => {
    const box = stage.current!.getBoundingClientRect(), at = stage.current!.querySelector(selector)?.getBoundingClientRect();
    return at ? [(at.left + at.width * x - box.left) / box.width, (at.top + at.height * y - box.top) / box.height] : [.5, .5];
  };

  return <StoryContext.Provider value={clock}>
    <main id="home" className="home">
      <div className="h-track" ref={track}>
        <div className="h-stage" ref={stage}>
          <Start {...props} trade={trade} own={own} onTrade={setPicked} />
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
