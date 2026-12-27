import { useEffect, useRef, useState } from "react";
import { Button } from "./Buttons";
import { Tear } from "./Dividers";
import { Tabs } from "./Tabs";
import chat from "./art/order-chat.webp";
import form from "./art/order-form.webp";
import cart from "./art/order-cart.webp";
import logo1 from "./art/logo-1.webp";
import logo2 from "./art/logo-2.webp";
import logo3 from "./art/logo-3.webp";
import video1 from "./art/video-1.webp";
import video2 from "./art/video-2.webp";
import video3 from "./art/video-3.webp";
import posts1 from "./art/posts-1.webp";
import posts2 from "./art/posts-2.webp";
import posts3 from "./art/posts-3.webp";
import writing1 from "./art/writing-1.webp";
import writing2 from "./art/writing-2.webp";
import writing3 from "./art/writing-3.webp";
import desk from "./art/desk.webp";
import footer from "./art/footer.webp";

const trades = ["Website", "Logo", "Video", "Social posts", "Writing"] as const;
const jobs = {
  Website: ["with online orders", [[chat, "A chat button"], [form, "An order form"], [cart, "A shop with payment"]]],
  Logo: ["a simple logo", [[logo1, "Just the mark"], [logo2, "A mark with colours and fonts"], [logo3, "A full brand kit"]]],
  Video: ["a short video", [[video1, "One quick reel"], [video2, "A one-minute ad"], [video3, "A film with a crew"]]],
  "Social posts": ["some posts", [[posts1, "A few pictures"], [posts2, "A month of posts"], [posts3, "Posts, captions and ads"]]],
  Writing: ["website content", [[writing1, "A few short lines"], [writing2, "Every page"], [writing3, "Pages and articles"]]],
} as const;

const phrases = [
  { quote: "a short video", state: "Unclear", point: "Length and number of videos" },
  { quote: "our gym's opening", state: "Clear", point: "A video for the gym opening" },
  { quote: "the clips and the logo", state: "Clear", point: "The client will send the clips and logo" },
  { quote: "Something catchy.", state: "Missing", point: "A reference for the style" },
  { quote: "by 20 January.", state: "Clear", point: "Their wish, not your promise" },
] as const;
const messageParts = ["Hi! We need ", " for ", ". We'll send ", ". ", " Need it ", ""];
const questions = [
  ["What work is it for?", "Websites, logos, videos, posts, apps and writing."],
  ["Do I need an account?", "No."],
  ["Which files work?", "Word, PDF and text."],
  ["Does it read Hinglish?", "Yes."],
  ["Can I change the reply?", "Yes, every word."],
];

function JobComparison() {
  const [trade, setTrade] = useState<typeof trades[number]>("Website");
  const [quote, cards] = jobs[trade];
  return <section className="comparison" aria-labelledby="comparison-title">
    <Tear index={0} />
    <div className="wrap section-pad">
      <h2 id="comparison-title">Same words. Different jobs.</h2>
      <Tabs id="trades" label="Kinds of work" values={trades} value={trade} onChange={setTrade} />
      <div id="trades-panel" role="tabpanel" aria-labelledby={"trades-tab-" + trade}>
        <p className="sample-quote"><mark>“{quote}”</mark></p>
        <div className="job-cards" key={trade}>
          {cards.map(([src, label]) => <figure key={src}>
            <img src={src} alt="" width="1024" height="1024" loading="lazy" />
            <figcaption>{label}</figcaption>
          </figure>)}
        </div>
      </div>
      <div className="survey">
        <div className="prices" aria-hidden="true">
          <span>₹7,000</span>
          <svg viewBox="0 0 200 20" preserveAspectRatio="none">
            <path d="M3 11 Q85 5 196 10 M182 2 L197 10 182 18" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span>₹1,00,000</span>
        </div>
        <p>We sent one website message to five freelancers. Their prices ran from ₹7,000 to ₹1,00,000.</p>
        <p className="fine">Our survey, 27 December 2026. Five answers.</p>
      </div>
    </div>
  </section>;
}

function Steps() {
  return <section className="steps" id="how-it-works" aria-labelledby="steps-title">
    <Tear index={1} />
    <div className="wrap section-pad">
      <h2 id="steps-title">Paste. Check. Send.</h2>
      <ol className="demo-steps">
        <li><h3>Paste the message.</h3>
          <div className="demo-crop"><div className="demo-ui">
            <strong>Your client's message</strong>
            <p className="demo-field">Hi! We need a simple logo for our gym. The name is Open Gym. We’d like it by 20 January.</p>
          </div></div>
        </li>
        <li><h3>See what's clear and what isn't.</h3>
          <div className="demo-crop"><div className="demo-ui">
            <p><span className="label confirmed">Clear</span> The name <mark>“Open Gym”</mark></p>
            <p><span className="label unclear">Unclear</span> Where it goes <mark>“a simple logo”</mark></p>
          </div></div>
        </li>
        <li><h3>Send three good questions.</h3>
          <div className="demo-crop"><div className="demo-ui">
            <strong>Reply</strong>
            <ol><li>Where will you use the logo?</li><li>Is there a look you like?</li><li>Who gives the final yes?</li></ol>
          </div></div>
        </li>
      </ol>
    </div>
  </section>;
}

function EvidenceDemo() {
  const [picked, setPicked] = useState<number | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const [focused, setFocused] = useState<number | null>(null);
  const paper = useRef<HTMLDivElement>(null);
  const [inView, setInView] = useState(0);
  useEffect(() => {
    const media = matchMedia("(prefers-reduced-motion: reduce)");
    function update() {
      if (!paper.current || media.matches) return;
      const { top, height } = paper.current.getBoundingClientRect();
      const progress = (innerHeight * .55 - top) / height;
      setInView(Math.max(0, Math.min(phrases.length - 1, Math.floor(progress * phrases.length))));
    }
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, []);
  const active = hover ?? focused ?? picked ?? inView;
  const point = phrases[active]!;
  return <section className="evidence-demo" aria-labelledby="evidence-title">
    <Tear index={2} />
    <div className="wrap section-pad evidence-layout">
      <h2 id="evidence-title">Their words, next to every point.</h2>
      <div className="launch-paper" ref={paper}>
        <p>{phrases.map(({ quote }, index) => <span key={quote}>{messageParts[index]}
          <button type="button" className="quote launch-quote" aria-pressed={active === index}
            aria-controls="launch-point" onPointerEnter={(event) => { if (event.pointerType === "mouse") setHover(index); }}
            onPointerLeave={() => setHover(null)} onFocus={() => setFocused(index)} onBlur={() => setFocused(null)}
            onClick={() => setPicked(index)}>{quote}</button>
        </span>)}{messageParts.at(-1)}</p>
        <div id="launch-point" className="launch-point" aria-live={picked !== null || focused !== null ? "polite" : "off"}>
          <span className={"label " + (point.state === "Clear" ? "confirmed" : point.state.toLowerCase())}>{point.state}</span>
          <strong>{point.point}</strong>
        </div>
      </div>
    </div>
  </section>;
}

export function HomeSections({ openExamples, focusMessage }: { openExamples: () => void; focusMessage: () => void }) {
  return <>
    <JobComparison />
    <Steps />
    <EvidenceDemo />
    <section className="desk-photo" aria-labelledby="desk-title">
      <Tear index={5} />
      <img src={desk} width="1536" height="1024" alt="" loading="lazy" />
      <div className="wrap desk-photo-inner"><div>
        <h2 id="desk-title">Got a message waiting?</h2>
        <Button variant="primary" onClick={focusMessage}>Check it now</Button>
      </div></div>
    </section>
    <section className="faq" id="good-to-know" aria-labelledby="faq-title">
      <Tear index={3} />
      <div className="wrap section-pad">
        <h2 id="faq-title">Good to know.</h2>
        <div className="faq-list">{questions.map(([question, answer]) => <details key={question}>
          <summary>{question}</summary><p>{answer}</p>
        </details>)}</div>
      </div>
    </section>
    <footer className="site-footer">
      <Tear index={4} />
      <div className="wrap footer-copy">
        <div><strong className="footer-wordmark">BriefReady</strong><p>Ask first. Quote better.</p></div>
        <div><nav aria-label="Footer">
          <a href="#how-it-works">How it works</a>
          <Button onClick={openExamples}>Try an example</Button>
          <a href="#good-to-know">Good to know</a>
        </nav><p>Made for CodeOfDuty 2026</p></div>
      </div>
      <img src={footer} alt="" width="1536" height="640" loading="lazy" />
    </footer>
  </>;
}
