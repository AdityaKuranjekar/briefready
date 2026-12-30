import { Button } from "../Buttons";
import "./guide.css";

export interface GuideState {
  openQuestions: number;
  replyCopied: boolean;
  /** A client link has been made for this message. */
  clientLink: boolean;
  /** Client answers the owner has not looked at. */
  answersWaiting: number;
  signed: boolean;
}

export type NextAction = "review" | "copy" | "link" | "check" | "signoff" | "handover";

/** The single best thing to do now. The order of these lines is the priority. */
export function nextStep({ openQuestions, replyCopied, clientLink, answersWaiting, signed }: GuideState): { action: NextAction; text: string; button: string } {
  if (signed) return { action: "handover", text: "Your client signed off. Write down what you agreed.", button: "Hand it over" };
  if (answersWaiting > 0) {
    const text = answersWaiting === 1 ? "Your client sent 1 answer. Check it before you price." : `Your client sent ${answersWaiting} answers. Check them before you price.`;
    return { action: "review", text, button: "Check answers" };
  }
  if (clientLink) return openQuestions > 0
    ? { action: "check", text: "Waiting for your client. See if anything has come in.", button: "Open client link" }
    : { action: "signoff", text: "Nothing is left to ask. Get your client to sign off.", button: "Ask for sign off" };
  if (openQuestions === 0) return { action: "link", text: "Nothing is left to ask. Send your client the link to sign off.", button: "Make client link" };
  if (replyCopied) return { action: "link", text: "Reply copied. Send the client link so answers come back here.", button: "Make client link" };
  const text = openQuestions === 1 ? "1 question is open. Copy the reply and send it." : `${openQuestions} questions are open. Copy the reply and send it.`;
  return { action: "copy", text, button: "Go to the reply" };
}

export function NextStep({ state, onAct }: { state: GuideState; onAct: (action: NextAction) => void }) {
  const { action, text, button } = nextStep(state);
  return <div className="guide-next">
    <p role="status">{text}</p>
    <Button className="guide-main" onClick={() => onAct(action)}>{button}</Button>
  </div>;
}
