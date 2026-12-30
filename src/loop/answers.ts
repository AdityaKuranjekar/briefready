import type { Proposal } from "./types";

// Wrongly calling an answer "open" only costs one more question, so this errs that way.
const unsettled = new RegExp([
  "\\bnot\\s+(?:yet\\s+)?(?:sure|decided|fixed|final)\\b", "\\b(?:do\\s*n[o'’]?t|dunno)\\s*know\\b", "\\bdunno\\b", "\\bno\\s+idea\\b",
  "\\bmay\\s*be\\b", "\\bperhaps\\b", "\\bpossibly\\b", "\\blater\\b(?!\\s+than)", "\\btbd\\b", "\\bup\\s+to\\s+you\\b", "\\byou\\s+(?:can\\s+)?decide\\b",
  "\\byour\\s+(?:call|choice)\\b", "\\bwhatever\\b", "\\banything\\b", "^\\W*any(?:\\s+one)?\\W*$",
  "\\b(?:i|we)(?:['’]?ll|\\s+will)\\s+(?:confirm|decide|see|check|think|tell|let\\s+you\\s+know|get\\s+back)\\b",
  "\\bwill\\s+(?:tell|let\\s+you\\s+know|confirm|decide)\\b", "\\blet\\s+me\\s+(?:think|check)\\b",
  "\\bdekh(?:\\s*(?:lenge|te|enge|ta|ti)|unga|ungi)\\b", "\\bsoch(?:\\s*(?:ke|kar)|enge|te|unga|ungi)\\b",
  "\\bbata(?:ye|a)?(?:unga|ungi|enge|denge)\\b", "\\babhi\\b.*\\b(?:nahi+n?|nhi)\\b", "\\bpata\\s+nah?i+n?\\b",
  "\\bb[aâ]a?d\\s+m(?:e|ei|ai)n?\\b", "\\bsha+yad\\b", "पता\\s+नहीं", "बाद\\s+में", "देखें?गे", "देख\\s+लेंगे", "शायद",
].join("|"), "iu");

export function answerKind(text: string): Proposal["kind"] {
  return !/[\p{L}\p{N}]/u.test(text) || unsettled.test(text) ? "open" : "answer";
}
