import { useState } from "react";
import { brief } from "./example";

const question = brief.questions[0]!;
const status = ["Waiting for the client", "One new answer", "Ready for the client to agree", "Agreed"];

/** The whole loop in four taps: the client answers, you accept, the client agrees. */
export function LoopDemo() {
  const [step, setStep] = useState(0);
  const [answer, setAnswer] = useState("");
  return <section className="l-part l-loop" id="loop" aria-labelledby="loop-title">
    <h2 id="loop-title">The client answers. You both agree.</h2>
    <p className="l-lead">Send one link. The client taps answers on a phone, with no account. Nothing changes in your brief until you accept it. Try both sides:</p>
    <div className="l-sides">
      <div className="l-mobile" data-turn={step === 0 || step === 2 || undefined}>
        <h3>Your client’s phone</h3>
        <div className="l-screen">
          {step === 0 && <><p>{question.question}</p>{question.options.map((option) =>
            <button key={option} type="button" className="l-choice" onClick={() => { setAnswer(option); setStep(1); }}>{option}</button>)}</>}
          {step === 1 && <p role="status">Sent. You answered “{answer}”.</p>}
          {step === 2 && <><p>Pages: <b>{answer}</b></p><p>Is this what you want?</p><button type="button" className="l-go" onClick={() => setStep(3)}>Yes, I agree</button></>}
          {step === 3 && <p role="status">You agreed to version 1. You can open it again from the same link.</p>}
        </div>
      </div>
      <div className="l-desk" data-turn={step === 1 || undefined}>
        <h3>Your page</h3>
        <p className="l-status" aria-live="polite">{status[step]}</p>
        <dl>
          <div data-label={step >= 2 ? "confirmed" : "unclear"}><dt>Pages</dt><dd>{step >= 2 ? answer : step === 1 ? <>The client says <b>{answer}</b></> : "To be confirmed"}</dd></div>
          <div data-label="confirmed"><dt>Budget</dt><dd>40,000 rupees</dd></div>
        </dl>
        {step === 1 && <button type="button" className="l-go" onClick={() => setStep(2)}>Accept this answer</button>}
        {step === 3 && <><p>If they write again and ask for more, BriefReady shows what is new compared with this version.</p>
          <button type="button" className="l-again" onClick={() => { setStep(0); setAnswer(""); }}>Start again</button></>}
      </div>
    </div>
  </section>;
}
