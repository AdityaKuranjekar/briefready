import { money } from "../copy";
import { inr, prices } from "../home/prices";

const Loaf = () => <svg viewBox="0 0 80 50" aria-hidden="true"><path d="M8 44V24C2 10 20 4 40 4s38 6 32 20v20z" fill="#d98a3d" /><path d="M24 14l6 14M38 11l6 14M52 13l5 13" stroke="#fbe3bd" strokeWidth="4" strokeLinecap="round" /></svg>;
const Cake = () => <svg viewBox="0 0 80 50" aria-hidden="true"><path d="M12 24h56v20H12z" fill="#f2b8c6" /><path d="M12 24c0-10 56-10 56 0 0 8-9 8-9 2 0 9-11 9-11 1 0 8-12 8-12 0 0 7-11 7-11 0 0 6-13 5-13-3z" fill="#fff" /><path d="M40 6v9" stroke="#d8432f" strokeWidth="4" strokeLinecap="round" /></svg>;
const Bun = () => <svg viewBox="0 0 80 50" aria-hidden="true"><path d="M8 38c0-20 14-32 32-32s32 12 32 32c0 8-64 8-64 0z" fill="#b86a2b" /><circle cx="28" cy="20" r="2.5" fill="#fbe3bd" /><circle cx="42" cy="14" r="2.5" fill="#fbe3bd" /><circle cx="54" cy="22" r="2.5" fill="#fbe3bd" /></svg>;

const sites = [
  { name: "One page", work: "Opening hours, a menu and a map.", body: <div className="w-one"><strong>Fresh bread, every morning</strong><Loaf /><span>Open 7 to 7</span></div> },
  { name: "An online shop", work: "Products, a cart, payments and delivery.", body: <div className="w-shop">{[[Loaf, "Sourdough"], [Cake, "Cake"], [Bun, "Buns"]].map(([Art, name]) => { const Draw = Art as typeof Loaf; return <div key={name as string}><Draw /><span>{name as string}</span><i>Add</i></div>; })}</div> },
  { name: "Cake bookings", work: "A calendar, order forms and reminders.", body: <div className="w-book"><strong>Pick a day</strong><div>{Array.from({ length: 21 }, (_, i) => <i key={i} data-on={i === 11 || undefined}>{i + 1}</i>)}</div></div> },
  { name: "A recipe blog", work: "New posts, which someone has to write.", body: <div className="w-blog"><Cake /><strong>Our lemon cake</strong><i /><i /><i /></div> },
];

export function FourWays() {
  const lowest = Math.min(...prices.flat()), highest = Math.max(...prices.flat());
  return <section className="l-part l-ways" aria-labelledby="ways">
    <h2 id="ways">They wrote “simple website”. Which one is it?</h2>
    <p className="l-lead">Each of these is a fair guess, and each is a different amount of work. BriefReady doesn’t guess. It marks the words unclear and writes the question for you.</p>
    <ul>{sites.map((site) => <li key={site.name}>
      <div className="l-site" aria-hidden="true"><div className="l-bar"><b>Bakery</b><span /><span /></div>{site.body}</div>
      <h3>{site.name}</h3><p>{site.work}</p>
    </li>)}</ul>
    <p className="l-survey">We showed one bakery message to five freelancers. Their prices went from <b>{inr(lowest)}</b> to <b>{inr(highest)}</b>. <small>{money.source}</small></p>
  </section>;
}
