/** The five steps of the tour. `selector` names real elements; with commas, the first one on screen wins, in the order written. */
export interface TourStep {
  selector: string;
  title: string;
  body: string;
  /** Said when the next step is not on screen yet. The tour waits here and moves on by itself when it appears. */
  hold?: string;
  /** Said while waiting, once this step's own element has left the screen. */
  away?: string;
}

export const TOUR_STEPS: TourStep[] = [
  { selector: "#message", title: "Paste their message", body: "Put your client's message here, just as they sent it.",
    hold: "Paste it here, or press an example. Then press Check this message.",
    away: "Answer these, or press See the draft brief. The tour carries on there." },
  { selector: "#client-message", title: "See what they told you", body: "Their words are marked. The brief sorts each point into confirmed, unclear or missing." },
  { selector: "#doc-panel", title: "Pick what to ask", body: "Press a question to see why it is there. Leave out any you do not want to ask." },
  { selector: ".answer .act .copy", title: "Copy the reply", body: "This copies the text exactly as you see it. You send it yourself." },
  { selector: ".client-loop, #finish-client", title: "Send the client link", body: "Your client can answer and sign off on one page. You choose what they see." },
];
