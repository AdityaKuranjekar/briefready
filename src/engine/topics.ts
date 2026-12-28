/** A rewording must still be about its own decision, in English or Hinglish. */
export const questionTopics: Record<string, RegExp> = {
  "pages.list": /pages?|section/i,
  // How they pay is another decision, even when the question names the order.
  "ordering.how": /^(?![^]*\bhow (?:\w+ ){1,3}pay\b)[^]*(?:order|mangwa)/i,
  "payments.how": /pay|bhugtan/i,
  "booking.how": /book|appointment|reservation|slot/i,
  "form.fields": /form|field|enquir|inquir/i,
  "social.count": /post/i,
  "social.captions": /caption/i,
  "video.footage": /footage|clips?|film|shoot|record/i,
  "video.channel": /where|shown?\b|play|platform|publish|upload|kaha[an]|dikha|chal/i,
  "video.length": /long|length|how many|second|minute|kitn|lamb/i,
  "content.who": /text|photos?|content|copy|words|pictures?|images?/i,
  "style.reference": /look|style|design|website|reference|pasand/i,
  "logo.exists": /logo/i,
  "logo.use": /(?=[^]*(?:logo|design|yeh kahan))(?=[^]*(?:use|print|where|kaha|lagega))/i,
  "logo.deliverables": /files?|format|png|svg|deliver/i,
  "logo.reference": /like|brand|reference|pasand/i,
  "deadline.date": /date|when|kab|deadline/i,
  "budget.range": /budget|price|spend|range|kitna/i,
  "approval.who": /final|approv|okay|sign|manzoori/i,
  "hosting.who": /domain|hosting/i,
  "upkeep.who": /up[- ]to[- ]date|updat|maintain|maintenance|upkeep|look(?:s|ing)? after|dekh/i,
  "app.platform": /android|iphone|ios|platform|run\b|chale/i,
  "app.features": /do\b|feature|kar\s*sak|kya kya/i,
  "writing.topics": /topic|cover|about|subject|baare/i,
  "writing.length": /long|length|words?|how many|kitn/i,
  "writing.reviewer": /check|review|verify|fact/i,
  "photo.count": /how many|kitn|products?|subjects?|items?/i,
  "photo.location": /where|shoot|location|kaha/i,
  "photo.use": /use|where|kaha|istemal/i,
  "document.count": /slides?|pages?|how many|kitn|long/i,
  "document.content": /content|text|material|draft|notes/i,
  "document.use": /use|present|print|email|istemal/i,
  "translation.scope": /pages?|sections?|files?|translat|anuvaad/i,
  "translation.languages": /language|bhasha|bhaasha/i,
  "translation.reviewer": /check|review|verify|proofread/i,
  "other.done": /finish|done\b|look like|complete|\bready\b|expect|poora|dikhna/i,
};

/** What a question is plainly about. One of these cannot be worn by any other decision, whatever word they share. */
const ownSubjects: [subject: RegExp, decisions: string[]][] = [
  [/\bhow (?:\w+ ){0,4}pay\b|\bpay(?:ments?)? (?:online|on delivery)\b|\bon delivery\b/i, ["payments.how"]],
  [/\bbooking\b[^?]*\bconfirm|\bconfirm\w*\b[^?]*\bbooking\b|\bsomeone books\b/i, ["booking.how"]],
  [/\bdomain\b|\bhosting\b/i, ["hosting.who"]],
  [/\bup[- ]to[- ]date\b|\bmaint(?:ain|enance)|\bupkeep\b/i, ["upkeep.who"]],
  [/\b(?:which|what) languages?\b/i, ["translation.languages"]],
];

export const aboutAnother = (decisionId: string, question: string): boolean =>
  ownSubjects.some(([subject, decisions]) => !decisions.includes(decisionId) && subject.test(question));
