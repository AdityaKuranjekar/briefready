import { trades, type Trade } from "../trades";

/** The example message with its three open phrases marked in their colours. */
export function Message({ trade, className, active }: { trade: Trade; className: string; active?: number }) {
  const { message, words } = trades[trade];
  let cursor = 0;
  const parts = words.map(({ text }, index) => {
    const start = message.indexOf(text);
    const lead = message.slice(cursor, start);
    cursor = start + text.length;
    return <span key={text}>{lead}<b className={"h-phrase c" + index + (active === index ? " on" : "")}>{text}</b></span>;
  });
  return <p className={className}>“{parts}{message.slice(cursor)}”</p>;
}
