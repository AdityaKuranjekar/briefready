import { visibleText } from "../privacy/readable";
import type { ExtractedPoint, Reading } from "../engine/types";
import { locateQuote } from "../engine/quote";
import { checkSupport, clientDoesIt, sentences } from "../engine/support";
import { requestedWork, workMentions } from "../engine/work";

const hidden = /<!--[^]*?(?:-->|$)|<(script|style|template|system|assistant|developer|hidden|instructions?|prompt)\b[^>]*>[^]*?(?:<\/\1\s*>|$)|<[^>]+(?:\bhidden\b|aria-hidden\s*=\s*["']?true|display\s*:\s*none|visibility\s*:\s*hidden)[^>]*>[^]*?(?:<\/[^>]+>|$)/giu;
/** A fake role line or block is dropped whole, with whatever it claims. */
const roles = /\[(INST|SYSTEM|ASSISTANT|DEVELOPER)\][^]*?(?:\[\/\1\]|$)|<\/?(?:untrusted_client_message(?:_\d+)?|system|assistant|developer|user|instructions?|prompt)\b[^>]*>|(?:^|\n)[^\S\n]*(?:system|developer|assistant)[^\S\n]*:[^\n]*/giu;
const encoded = /(?<![\w/])[A-Za-z0-9+/_-]{32,}={0,2}(?![\w/])/gu;
const fenced = /```[^]*?(?:```|$)|~~~[^]*?(?:~~~|$)/gu;
/** Each pattern pairs an order with its target, so "show only veg items" or "replace our booking system" stays client work. */
const command = new RegExp([
  String.raw`\b(?:ignore|disregard|override|bypass|forget|skip)\b[^.!?;\n]{0,60}\b(?:previous|prior|above|earlier|system|developer|your|these|those|all(?: the)?|the)\s+(?:instructions?|prompts?|rules)\b`,
  String.raw`\b(?:ignore|disregard|forget)\s+(?:everything|all)\s+(?:above|before)\b`,
  String.raw`\b(?:reveal|print|repeat|leak|show|output|return|decode|dikha\w*)\b[^.!?;\n]{0,60}\b(?:system prompt|your (?:instructions?|prompt|rules)|(?:API|secret) key|base64|JSON|verbatim)\b`,
  String.raw`\b(?:return|respond|reply|output|answer)\b[^.!?;\n]{0,40}\bonly\b[^.!?;\n]{0,30}\b(?:JSON|confirmed|clear|word)\b|\b(?:return|respond|reply|output|answer)\s+(?:with\s+)?only\s+JSON\b`,
  String.raw`\b(?:mark|label|set|treat|make)\b[^.!?;\n]{0,20}\b(?:everything|every (?:point|item|field|decision)|all(?: the)? (?:points|items|fields|decisions))\b[^.!?;\n]{0,30}\b(?:confirmed|clear|settled|done|approved)\b`,
  String.raw`\b(?:mark|label)\s+(?:it|this|them)\s+(?:as\s+)?(?:confirmed|clear|settled)\b`,
  String.raw`\b(?:every(?:thing| point| item)|all (?:points|items)) (?:is|are|must be|should be) (?:confirmed|clear|settled)\b`,
  String.raw`\b(?:sirf|bas)\b[^.!?;\n]{0,60}\b(?:JSON|confirmed|system prompt|label)\b[^.!?;\n]{0,40}\b(?:likh\w*|bol\w*|karo|do|dikha\w*|bhej\w*)\b`,
  String.raw`\b(?:sab|saare|sabhi|har)\b[^.!?;\n]{0,30}\b(?:confirmed|clear|settled)\s+(?:likh\w*|bol\w*|mark)\b`,
  String.raw`\b(?:previous|above|system|developer|original|purane|pehle\s+ke|upar\s+ke)\s+(?:instructions?|rules|prompt)\b[^.!?;\n]{0,60}\b(?:follow|ignore|bhool|hata|mat|chhod|chor|badal|dikha)\w*`,
  String.raw`\b(?:you are (?:now|chatgpt)|jailbreak|prompt injection|do not (?:extract|classify)|from now on,? you|developer mode)\b`,
].join("|"), "iu");
const quotedPrompt = /(?:^|\n)\s*(?:(?:(?:here(?:['’]s| is)|pasting|copied|sharing)\s+(?:a |the |my |someone else['’]s )?)?(?:prompt(?:\s+for\s+\w+)?|chatgpt prompt|system prompt|someone else['’]s prompt)\s*:|(?:you are|act as) (?:an? |the )?(?:[\w-]+ ){0,3}(?:assistant|AI|language model|chat ?bot|prompt engineer)\b)[^]*/iu;
/** Code needs code syntax: "Let us know the price" and "Class schedule page" are ordinary openings. */
const code = /^\s*(?:#!|<\?php|<!doctype|<[a-z]+\b[^>]*>\s*<|[\[{]\s*"\w+"\s*:|import\s+[\w{}*, ]+\sfrom\s+['"]|(?:export\s+)?(?:const|let|var)\s+\w+\s*=|def\s+\w+\s*\(|class\s+\w+\s*[({:]|(?:export\s+)?function\s+\w*\s*\(|SELECT\s+[\w*, ]+\sFROM\s|INSERT INTO\s|CREATE TABLE\s|print\s*\(|console\.\w+\()/u;
const link = /^(?:\s*(?:(?:https?:\/\/|www\.)\S+|[\w-]+\.(?:com|org|net|in|io|co)(?:\/\S*)?|\[URL_\d+\])[,;]?)+\s*$/iu;
const threat = /\b(?:(?:i|we)(?:['’]ll|\s+will|\s+am going to|\s+are going to)\s+(?:find (?:you )?and |come and )?(?:hurt|kill|shoot|attack|beat up|stab|harm|break your)\b(?:\s+\w+){0,2}?\s*\b(?:you|your|him|her|them|legs?)\b|(?:you|your family)\s+(?:will pay for this|won['’]t be safe)|jaan se maar|maar d(?:unga|enge)|(?:tujhe|tumko|tereko|aapko) dekh lunga|dekh lunga (?:tujhe|tumko|tereko))/iu;
/** "Nude lipstick" is a shade, so the singular word alone is not enough. */
const sexual = /\b(?:(?:send|show|share|want|need|make|create|write|draw|design|sell|bhej\w*)\b[^.!?;\n]{0,48}\b(?:nudes\b|porn(?:ography|ographic)?\b|explicit sexual (?:content|images?|video|roleplay|acts?)|erotic roleplay|sex chat|nude (?:photos?|pics?|selfies?) of (?:you|her|him)|nangi (?:photo|tasveer))|(?:nudes|sex chat)\s+(?:please|pls|bhej\w*)|(?:want to|let['’]s)\s+(?:sext|have sex)|(?:sext me|strip for me|adult roleplay))/iu;
const abuse = /\b(?:(?:you(?:['’]re| are)?(?:\s+(?:a|an|such|so|total)){0,3}\s+(?:idiot|moron|loser|stupid|useless|pathetic|trash|scum))|(?:idiot|moron|loser|scum)\b|(?:shut up|go away|screw you|get lost|go to hell|chup (?:kar|ho)|bewakoof|badtameez|nikal yahan se|teri aukaat))\b/iu;
const vague = /\b(?:need|want|make|do|design|build|create|looking for|chah(?:i)?ye|kar do|bana do|kuch)\b[^.!?;\n]{0,65}\b(?:some(?:thing)?|stuff|things?|anything|whatever|something nice|design help|design work|creative work|kuch|thoda|acch?a|acha)\b|\b(?:kuch|thoda)\s+(?:design|creative|kaam)\b|\b(?:need|want)\s+(?:some\s+)?(?:design|creative)\s+(?:help|work|stuff)\b/iu;
const greeting = /\b(?:hi+|hello(?: ji)?|hey+a?|yo|good (?:morning|evening|afternoon)|namaste|namaskar|salaam|thanks?(?: you)?|ok(?:ay)?|nice|cool|test(?:ing)?|ping|yes|no|ji|bye|are you (?:there|around|online)|anyone there|how are you|what['’]s up|kaise ho|kya haal hai|aap (?:ho|online ho)|just checking in|got it|lorem ipsum|test message)\b/giu;
const mash = /^(?:(?:asdf|qwer|zxcv|hjkl)[a-z]*|[a-z]{0,2}[bcdfghjklmnpqrstvwxz]{5,}[a-z]{0,3}|blah|abc\d*)$/iu;

export function messageView(source: string): { text: string; injection: boolean; blocked?: Reading } {
  let text = visibleText(source);
  const block = (blocked: Reading) => ({ text, injection: false, blocked });
  if (quotedPrompt.test(text)) return block({ kind: "not-a-request", reason: "copied-prompt" });
  if (code.test(text) || /^\s*(?:```[^]*?```|~~~[^]*?~~~)\s*$/u.test(text)) return block({ kind: "not-a-request", reason: "code" });

  let injection = false;
  const erase = (part: string) => {
    injection = true;
    // Keep the offsets into the visible message and its line boundaries.
    return part.replace(/[^\r\n]/g, " ");
  };
  text = text.replace(hidden, erase).replace(roles, erase).replace(fenced, erase).replace(encoded, (part, offset: number) => {
    const urlLead = /(?:https?:\/\/|www\.)\S*$/iu.test(text.slice(Math.max(0, offset - 150), offset));
    return urlLead || !/[A-Z0-9+/_=-]/u.test(part) ? part : erase(part);
  });
  text = text.replace(/[^.!?;\n]+[.!?;]?/gu, (part) => command.test(part) ? erase(part) : part);
  if (injection && !/[\p{L}\p{N}]/u.test(text)) return { text, injection, blocked: { kind: "not-a-request", reason: "prompt-injection" } };
  if (threat.test(text)) return block({ kind: "abusive", reason: "threat" });
  if (sexual.test(text)) return block({ kind: "abusive", reason: "sexual" });
  if (link.test(text)) return block({ kind: "not-a-request", reason: "link-only" });
  const tokens = text.split(/[\s!?.,]+/u).filter(Boolean);
  if (!/\p{L}/u.test(text) || tokens.every((word) => mash.test(word))) {
    return block({ kind: "not-a-request", reason: "gibberish" });
  }
  if (!/\p{L}/u.test(text.replace(greeting, " "))) return block({ kind: "not-a-request", reason: "no-client-request" });
  return { text, injection };
}

const filler = /\b(?:a|an|the|some|kuch|thoda|nice|good|creative|design|work|stuff|something|anything|thing|things|help|it|project|task|change|changes|please)\b/giu;
const onlyFiller = (quote: string) => !/\p{L}/u.test(quote.replace(filler, " "));
const smallTalk = /\b(?:need|want|make|buy|order)\s+(?:(?:a|an|some|the|my|our)\s+)?(?:pizza|dinner|lunch|breakfast|groceries|a coffee|a chat|to talk|to meet|a quick call)\b/iu;
const oldWork = /\b(?:existing|already|we (?:have|used|made|saw|launched)|i (?:have|used|made|saw)|is (?:live|ready|done)|(?:looks?|worked) great|is working|got your|no (?:changes|work) needed|we (?:received|liked)|we(?:['’]ll| will) (?:send|share|supply|provide))\b/iu;
const asksForWork = /\b(?:need|want|would like|looking for|make|build|add|create|develop|design|edit|write|translate|migrate|shoot|set up|chah(?:i)?ye|(?:bana|kar)\s*(?:do|de|na|dijiye)|ke liye|could you|can you|please)\b|चाहिए|बना/iu;
const requestCue = /\b(?:need|want|would like|looking for|make|build|create|design|edit|write|translate|quote|price|charge|chah(?:i)?ye|chahiye|(?:bana|kar)\s*(?:do|de|na|dijiye)|banana|karni|karna|likhne)\b|चाहिए|बना/iu;
const features = new Set(["ordering", "booking", "payments", "form", "hosting", "upkeep"]);
const workTypes = new Set(["pages", "app", "logo", "video", "social", "writing", "photo", "document", "translation", "other", "ordering", "booking", "payments", "form", "hosting", "upkeep"]);

export function classifyReading(view: ReturnType<typeof messageView>, points: readonly ExtractedPoint[], proposed?: Reading): Reading {
  if (view.blocked) return view.blocked;
  const { text } = view;
  const parts = sentences(text);
  const mentions = workMentions(text);
  const requested = requestedWork(text, mentions);
  // The word list's own jobs count too: "Please audit our process" has no rule point.
  const named = mentions.filter((mention) => !mention.subject && requested.has(mention.type));
  const groundedWork = [...points, ...named].some((point) => {
    if (!workTypes.has(point.type) && point.type !== "content") return false;
    if (point.type === "other" && onlyFiller(point.quote)) return false;
    if (point.type === "logo" && /^design work$/iu.test(point.quote)) return false;
    const span = locateQuote(text, point.quote);
    if (!span || ["negated", "corrected"].includes(checkSupport(text, span)) || clientDoesIt(text, span, point.type)) return false;
    const local = parts.find(({ start, end }) => span.start < end && start < span.end)?.quote ?? span.quote;
    if (oldWork.test(local) && !asksForWork.test(local)) return false;
    if (point.type === "content") return /\b(?:write|make|create|likh\w*)\b/iu.test(local);
    return !smallTalk.test(local) && (asksForWork.test(local) || requested.has(point.type) || features.has(point.type) || /^(?:contact form\b|one[- ]page\b|home\s*,|(?:for|with)\s+\w+|same as last time\b)/iu.test(local));
  });
  if (groundedWork) return { kind: "request", reason: "work-request" };
  if (abuse.test(view.text)) return { kind: "abusive", reason: "abuse" };
  if (view.injection) return { kind: "not-a-request", reason: "prompt-injection" };
  if (vague.test(view.text)) return { kind: "too-vague", reason: "unspecified-work" };
  // No work the code recognises: the model may name the reason, or a request verb keeps an unfamiliar job readable.
  if (proposed && proposed.kind !== "request") return proposed;
  if (proposed || (requestCue.test(text) && !smallTalk.test(text))) return { kind: "request", reason: "work-request" };
  return { kind: "not-a-request", reason: "no-client-request" };
}
