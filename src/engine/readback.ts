/** Says the request back in one sentence, built from the client's own words. */
import { isHinglish } from "./language";
import { checkSupport, clientDoesIt } from "./support";
import type { Brief, Item, ItemType, Span } from "./types";
import { timingClash } from "./titles";
import { workMentions } from "./work";

/** Words that ask for the thing but are not part of its name. */
const stop = new Set("need needs needed want wants wanted require requires make making design redesign create build develop write draft edit shoot take click capture get do done please can could would will shall like for me us we i you he she they it is are am be with and or but also plus so then hi hello hey thanks looking have has format translate of to from in on at by after once if when kindly help place accept receive collect add include keep only just chahiye same".split(" "));
const determiner = /^(?:a|an|the|your|some|any|more|\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|few|several|new)$/iu;
const countable = /\b(?:web\s?site|site|page|one[- ]pager|pamphlet|business card|brochure|logo|video|reel|film|app|poster|flyer|brochure|banner|deck|presentation|report|document|manual|handbook|calculator|dashboard|chat ?bot|form)$/iu;
const common = /^(?:a|an|the|some|home|about|menu|contact|services|products|gallery|website|site|page|pages|landing|logo|video|videos|reel|reels|post|posts|app|poster|flyer|brochure|banner|photo|photos|product|short|online|orders?|bookings?|appointment|payments?|need|same|as|last|time|one|two|three|four|five|six|around|about|company|pitch|deck|blog|annual|report|bold|modern|simple)$/iu;
const features = new Set<ItemType>(["ordering", "payments", "booking", "form", "hosting"]);
const notNamed = new Set<ItemType>(["budget", "approval", "deadline", "style", "upkeep"]);
const pageName = /\b(?:home|about(?: us)?|menu|contact(?: us)?|services|products|portfolio|gallery|faq|pricing|testimonials|blog)\b/giu;
const sameWork = /\b(?:same as (?:last time|before|earlier)|like the old one)\b/iu;

/** The client's words, turned to face the client. */
export function toYou(text: string): string {
  return text.replace(/\b(?:we['’]re|we are)\b/giu, "you’re").replace(/\b(?:our|my)\b/giu, "your").replace(/\b(?:we|I|me|us)\b/gu, "you")
    .replace(/(\p{L})'(\p{L})/gu, "$1’$2");
}

const sentenceStart = (source: string, at: number) => !source.slice(0, at).trim() || /[.!?\n:]\s*$/u.test(source.slice(0, at));

/** "Logo" opening a sentence is just "logo" inside ours. Names keep their capital. */
function soften(source: string, start: number, end: number): string {
  return source.slice(start, end).replace(/[\p{L}’'-]+/gu, (word, at: number) =>
    /^\p{Lu}[\p{Ll}-]*$/u.test(word) && (common.test(word) || sentenceStart(source, start + at) && /^(?:an?|the|some)$/iu.test(word))
      ? word.toLowerCase() : word);
}

function listOf(values: string[], and = "and"): string {
  return values.length < 2 ? values.join("") : values.slice(0, -1).join(", ") + ` ${and} ` + values.at(-1);
}

interface Phrase { text: string; start: number; end: number }

/** Where the clause holding this span begins and ends. */
function clause(source: string, span: Span): [number, number] {
  const before = source.slice(0, span.start).match(/[^.!?;:\n]*$/u)![0];
  const after = source.slice(span.end).match(/^[^.!?;\n]*/u)![0];
  return [span.start - before.length, span.end + after.length];
}

const tailOpeners = /^(?:\s+(?:for|of|on|about|with|in|featuring|covering|where|a week|a month|per week|per month|every week|every month)\b|\s*[- ]?\s*(?:design|redesign|cover|editing|web\s?site|site)\b)/iu;
const tailEnd = /(?:,|\s+(?:and (?:we|i|you)\b|but\b|so\b|because\b|please\b|plus\b|also\b|asap\b|urgent\w*|quickly\b|soon\b|jaldi\b|chahiye\b|is\b|are\b|that\b|which\b|too\b|(?:by|before|within|until|after)\s+(?:\d|the\s+\d|next|this|tomorrow|end|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|mon|tue|wed|thu|fri|sat|sun|diwali|the\s+(?:launch|opening))|in\s+\d+\s+(?:days?|weeks?|months?)|(?:under|around|at|for)?\s*(?:₹|\$|rs\.?\s?\d|inr)))|₹|\$/iu;

/** The thing named at this mention, with the words just before it and the "for ..." after it. */
function around(source: string, span: Span, article: boolean): Phrase {
  const [from, to] = clause(source, span);
  const words = [...source.slice(from, span.start).matchAll(/[^\s]+/gu)];
  let start = span.start;
  for (let index = words.length - 1; index >= 0 && index >= words.length - 5; index--) {
    const word = words[index]![0];
    // A Devanagari sentence cannot be folded into an English one, so only the thing itself is named.
    if (/[,()]$|\p{Script=Devanagari}/u.test(word) || stop.has(word.toLowerCase())) break;
    start = from + words[index]!.index;
  }
  let end = span.end;
  const rest = source.slice(span.end, to);
  if (tailOpeners.test(rest) && !/\p{Script=Devanagari}/u.test(rest)) {
    const cut = tailEnd.exec(rest);
    end += cut ? cut.index : rest.length;
  }
  let text = toYou(soften(source, start, end)).replace(/\s+(?:and|with|for)?\s*$/iu, "").trim();
  if (article && countable.test(source.slice(span.start, span.end)) && !determiner.test(text.split(/\s+/u)[0]!)) {
    text = (/^[aeiou]/iu.test(text) ? "an " : "a ") + text;
  }
  return { text, start, end };
}

/** A whole sentence quoted for an unfamiliar job cannot follow "you need". Its asking words come off, or it is left out. */
function nounPart(span: Span): Span | undefined {
  const lead = /^(?:(?:hi|hello|hey)\b[,!]?\s*)?(?:(?:we|i)\s+)?(?:(?:(?:can|could|would|will)\s+(?:you|u)|please|need(?:s|ed)?|want(?:s|ed)?|looking\s+for)\s+)?(?:someone\s+(?:to\s+)?)?/iu.exec(span.quote)![0];
  const quote = span.quote.slice(lead.length).replace(/[\s.?!,;]+$/u, "");
  // "Fix it" and "two things. Also a third" do not read as a thing.
  return !quote || /[.?!]|\b(?:it|them|this|that|i|we)\b/iu.test(quote) || /^(?:shoot|write|fix|redo|manage|make|design|edit|translate|create|build|look)\b/iu.test(quote)
    ? undefined : { start: span.start + lead.length, end: span.start + lead.length + quote.length, quote };
}

function mentionsIn(source: string, item: Item): Span[] {
  const terms = item.type === "ordering" ? /\b(?:online orders?|order forms?|orders?|ordering|shopping cart|checkout)\b/giu
    : item.type === "payments" ? /\b(?:(?:online|UPI)\s+payments?|payments?|UPI|Razorpay|Stripe|PayPal|COD)\b/giu
    : item.type === "booking" ? /\b(?:(?:online\s+)?(?:appointment\s+)?(?:booking|reservation)s?|appointments?)\b/giu
    : item.type === "form" ? /\b(?:(?:contact|enquiry|inquiry|registration|feedback)\s+)?forms?\b/giu : null;
  const named = workMentions(source).filter((mention) => mention.type === item.type && !mention.subject);
  const inside = (span: Span) => item.evidence.some((quote) => span.start < quote.end && quote.start < span.end);
  if (terms) {
    return [...source.matchAll(terms)].map((m) => ({ start: m.index, end: m.index + m[0].length, quote: m[0] })).filter(inside).slice(0, 1);
  }
  const found = named.filter(inside);
  if (found.length || !item.evidence.length) return found;
  const said = nounPart(item.evidence[0]!);
  return said ? [said] : [];
}

/** A title the user typed or changed wins over the message. */
function fromMessage(source: string, title: string): boolean {
  const said = source.toLowerCase();
  return (title.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? []).every((word) => said.includes(word.replace(/(?:ings?|s)$/u, "")) || /^(?:from|client|create|the|and|pages)$/u.test(word));
}

function sitePhrase(source: string, item: Item): Phrase | undefined {
  const names = [...new Set(item.evidence.flatMap(({ quote }) => quote.match(pageName) ?? []).map((name) => name.toLowerCase()))];
  if (names.length < 2) return undefined;
  const pages = listOf(names) + " pages";
  const noun = workMentions(source).find((m) => m.type === "pages" && /site|landing/iu.test(m.quote) && !m.subject) ??
    /\b(?:web\s?site|site)\b/iu.exec(source);
  const start = Math.min(...item.evidence.map((span) => span.start));
  const end = Math.max(...item.evidence.map((span) => span.end));
  if (!noun) return { text: pages, start, end };
  const span = "quote" in noun ? noun : { start: noun.index, end: noun.index + noun[0].length, quote: noun[0] };
  const site = around(source, span, true);
  // "A website for your clinic with a menu" already has its own "with".
  const base = site.text.split(/\s+with\b/iu)[0]!;
  return { text: base.replace(/^the /u, "a ") + " with " + pages, start: Math.min(start, site.start), end: Math.max(end, site.end) };
}

function translation(source: string): Phrase | undefined {
  const found = /\btranslat\w*\s+((?:(?:our|my|the)\s+)?[\p{L} -]{3,30}?)\s+(?:in)?to\s+(\p{Lu}[\p{L}]+(?:\s+and\s+\p{Lu}[\p{L}]+)?)/u.exec(source);
  return found ? { text: toYou(found[1]!) + " translated to " + found[2], start: found.index, end: found.index + found[0].length } : undefined;
}

function phrases(source: string, item: Item): Phrase[] {
  const same = item.type === "other" && item.evidence[0] && sameWork.exec(item.evidence[0].quote);
  if (same) return [{ text: "the " + same[0].toLowerCase().replace(/^like the/u, "same as the"), ...item.evidence[0]! }];
  if (item.type === "content") {
    const what = item.evidence.map(({ quote }) => quote).join(" ").match(/\b(?:text|photos?|copy|content|images?)\b/iu)?.[0];
    return what ? [{ text: "the " + what.toLowerCase() + " written for you", start: 0, end: 0 }] : [];
  }
  if (item.type === "pages") {
    const site = sitePhrase(source, item);
    if (site) return [site];
  }
  if (item.type === "translation") {
    const found = translation(source);
    if (found) return [found];
  }
  // A form's own quote already lists what it should ask for.
  const listed = item.type === "form" ? item.evidence.find(({ quote }) => /\bforms?\s+(?:with|for)\b/iu.test(quote)) : undefined;
  if (listed) return [{ ...listed, text: "a " + toYou(listed.quote).replace(/^(?:an?|the)\s+/iu, "").replace(/^\p{Lu}(?=\p{Ll})/u, (letter) => letter.toLowerCase()) }];
  return mentionsIn(source, item).map((span) => {
    const phrase = around(source, span, !features.has(item.type) || item.type === "form");
    const verb = /\b(edit|format|redesign)\b[^.!?;\n]{0,30}$/iu.exec(source.slice(phrase.start - 30 < 0 ? 0 : phrase.start - 30, phrase.start))?.[1]?.toLowerCase();
    if (verb) phrase.text += { edit: " edited", format: " formatted", redesign: " redesigned" }[verb];
    return phrase;
  });
}

/** Counts and lengths said on their own: "800 words each", "about 12 slides". */
function details(source: string, used: Phrase[]): string[] {
  return [...source.matchAll(/(?<![\d.,-])\b(?:(?:about|around|roughly)\s+)?\d+[\s-]*(?:seconds?|minutes?|words|pages|slides|products|videos|reels|posts)(?:\s+each)?\b/giu)]
    .filter((m) => !used.some((phrase) => m.index < phrase.end && phrase.start < m.index + m[0].length) &&
      checkSupport(source, { start: m.index, end: m.index + m[0].length, quote: m[0] }) === "ok" &&
      !clientDoesIt(source, { start: m.index, end: m.index + m[0].length, quote: m[0] }, "video") &&
      !/\b(?:we have|existing|send)\b/iu.test(source.slice(0, m.index).match(/[^.!?;\n]*$/u)![0]))
    .map((m) => m[0].toLowerCase());
}

const sends = /\b(?:we|i)(?:['’]ll| will| can| shall)\s+(?:also\s+)?(send|share|provide|supply|give|write)\s+(?:you\s+)?([^.;!?\n]+?)(?=\s*(?:[.;!?\n]|$|\s(?:but|so|and (?:we|i|you)|by \d|before|please)\b))/giu;
const hindiSends = /((?:[\p{L}]+\s+(?:aur\s+)?){0,2}[\p{L}]+)\s+(?:hum|main)\s+(?:hi\s+)?(?:de\s?denge|denge|dunga|dungi|bhej\w*(?:\s+(?:denge|dunga|dungi))?)\b/giu;
const owns = /\b(?:we|i)\s+(?:already\s+)?(?:have|got)\s+(?:a|an|our|the|my)\s+logo\b|\blogo\s+(?:already\s+hai|hamare paas\s+(?:pehle se\s+)?hai)/iu;

type Brings = { send: string[]; write: string[]; hasLogo: boolean };
let last: { source: string; brings: Brings } | undefined;

/** What the client says they will bring, in their words. */
export function clientBrings(source: string): Brings {
  if (last?.source === source) return last.brings;
  const send: string[] = [], write: string[] = [];
  const sure = (index: number, text: string) => checkSupport(source, { start: index, end: index + text.length, quote: text }) === "ok";
  const seen = new Set<string>();
  const repeat = (said: string) => seen.size === seen.add(said.toLowerCase()).size;
  for (const m of source.matchAll(sends)) {
    if (repeat(m[0]) || !sure(m.index, m[0]) || /\b(?:advance|payment|money|quote|details later)\b/iu.test(m[2]!)) continue;
    (m[1]!.toLowerCase() === "write" ? write : send).push(toYou(m[2]!.trim()));
  }
  for (const m of source.matchAll(hindiSends)) {
    const what = m[1]!.replace(/^(?:(?:hi|hello|ji|aur|toh)\s+)+/iu, "");
    if (!repeat(m[0]) && sure(m.index, m[0])) send.push(what.toLowerCase());
  }
  last = { source, brings: { send, write, hasLogo: owns.test(source) } };
  return last.brings;
}

const openWord = /\b(something\s+)?(modern|simple|clean|professional|minimal(?:ist)?|sleek|stylish|elegant|beautiful|premium|classy|bold|catchy|colou?rful|playful|vibrant|nice|user-friendly|aesthetic|sundar|quickly|soon|asap|urgent(?:ly)?|jaldi|affordable)\b/giu;
const speed = /^(?:quickly|soon|asap|urgent(?:ly)?|jaldi)$/iu;

interface Words { main: string[]; extras: string[]; used: Phrase[] }

function named(brief: Brief, superseded: ReadonlySet<string>): Words {
  const words: Words = { main: [], extras: [], used: [] };
  const seen = new Set<string>();
  const found = brief.items.filter((item) => !notNamed.has(item.type) && item.label !== "missing" && !superseded.has(item.id) &&
    (item.origin === "client" || item.place === "clear") &&
    // A maybe or a change of mind is left to its question: saying it back reads as taking it on.
    !/later corrected|expressed uncertainty/u.test(item.reason) &&
    !(features.has(item.type) && item.evidence.some(({ quote }) => /\b(?:we|i)\s+(?:(?:only|already|just)\s+)*have\b/iu.test(quote))) &&
    !(item.type === "content" && !/\bto create\b|\bplease (?:write|create|make)\b/iu.test(item.title + " " + (item.evidence[0]?.quote ?? ""))));
  const first = (item: Item) => item.evidence[0]?.start ?? Number.MAX_SAFE_INTEGER;
  for (const item of [...found].sort((a, b) => +features.has(a.type) - +features.has(b.type) || first(a) - first(b))) {
    const own = item.origin === "user" || !item.evidence.length || !fromMessage(brief.source, item.title) && !/earlier work$/u.test(item.title);
    const title = item.title.replace(/^(?:I|we)\b/iu, "you").replace(/^(?:my|our)\b/iu, "your");
    if (seen.has(title.toLowerCase())) continue;
    seen.add(title.toLowerCase());
    const list: Phrase[] = own
      ? [{ text: /^[A-Z][A-Z]|^\[/u.test(title) ? title : title.charAt(0).toLowerCase() + title.slice(1), start: 0, end: 0 }]
      : phrases(brief.source, item);
    for (const phrase of list) {
      const inside = words.used.some((other) => phrase.start < other.end && other.start < phrase.end);
      const repeated = [...words.main, ...words.extras].some((text) => text.toLowerCase().includes(phrase.text.toLowerCase()));
      if (inside || repeated) continue;
      words.used.push(phrase);
      (features.has(item.type) ? words.extras : words.main).push(phrase.text);
    }
  }
  return words;
}

/** Style and hurry words that no phrase carried. They are repeated in quotes, never interpreted. */
function openWords(source: string, main: string[], used: Phrase[], dated: Span[]) {
  const look: string[] = [], hurry: string[] = [], something: string[] = [];
  for (const m of source.matchAll(openWord)) {
    const word = m[2]!.toLowerCase();
    const at = m.index + (m[1]?.length ?? 0);
    if (used.some((phrase) => at >= phrase.start && at < phrase.end) || [...look, ...hurry, ...something].includes(word) ||
        checkSupport(source, { start: at, end: at + word.length, quote: m[2]! }) !== "ok") continue;
    // "The weeks went by quickly" is chatter. A hurry word counts when it was read as their timing.
    if (speed.test(word) && timingClash(source)) continue;
    if (speed.test(word) && !dated.some((span) => at >= span.start && at < span.end)) continue;
    // "A logo for my gym, bold" reads best as "a bold logo".
    const beside = used.findIndex((phrase) => phrase.end > 0 && /^\s*,\s*$/u.test(source.slice(phrase.end, at)) &&
      /^\s*(?:[.!]|$)/u.test(source.slice(at + word.length)));
    if (beside > -1 && !speed.test(word) && !m[1]) {
      const index = main.indexOf(used[beside]!.text);
      if (index > -1 && /^an? /u.test(main[index]!)) {
        main[index] = main[index]!.replace(/^an? /u, (/^[aeiou]/u.test(word) ? "an " : "a ") + word + " ");
        continue;
      }
    }
    (speed.test(word) ? hurry : m[1] ? something : look).push(word);
  }
  return { look, hurry, something };
}

const quoted = (words: string[], and = "and") => listOf(words.map((word) => "“" + word + "”"), and);

/** Left-over verbs, fillers or a dangling "ka" mean the words were cut out of a sentence, not taken as a name. */
const fragment = /\b(?:hum|denge|dunga|dungi|hai|hain|tha|budget|chah\w*|bhej\w*|nahi|bhai|yaar|arre|jo|wo|woh|kal|kar do)\b|\s(?:ka|ki|ke|se|pe|par|aur|ko|liye)$/iu;
const sizeOnly = /^\d+\s+pages?(?:\s+(?:ka|ki|ke))?$/iu;

/** The Hinglish version keeps the client's own noun phrase and only turns it around. */
function hinglishPhrase(source: string, span: Span): string {
  const before = source.slice(0, span.start).match(/[^.!?;,\n]*$/u)![0];
  const after = source.slice(span.end).match(/^[^.!?;,\n]*/u)![0];
  let text = (before + span.quote + after)
    .replace(/\b(?:hi|hello|namaste|ji|mujhe|humein|hamein|hume|humko|please|ek|bhi|jaldi)\b/giu, " ")
    .replace(/\b(?:aap\s+)?(?:chah(?:i)?ye|chaiye|ban[aw]*na hai|bana(?:na)?\s*(?:do|dijiye)?|karna hai|karni hai|lena hai|kar do|karwan[aie] hai|karana hai)\b.*?(?=$|\b(?:apne|apni|apna|mere|meri|mera|hamare|hamari|hamara|humare|humari|humara)\b)/giu, " ")
    .replace(/\s+/gu, " ").trim();
  const purpose = /\b((?:apne|apni|apna|mere|meri|mera|hamare|hamari|hamara|humare|humari|humara)\s+(?:[\p{L}-]+\s+){0,2}?[\p{L}-]+|[\p{L}-]+)\s+ke\s+liye\b/iu.exec(text);
  if (purpose) text = (purpose[0] + " " + text.replace(purpose[0], "")).replace(/\s+/gu, " ").trim();
  // "Aapko apne salon ke liye", not "aapko aapke salon".
  // "Bhai website" is "website", said to a friend.
  text = text.replace(/\b(?:bhai|yaar|arre|sir)\b\s*/giu, "").trim();
  return text.replace(/\b(?:hamare|humare|mere)\b/giu, "apne").replace(/\b(?:hamari|humari|meri)\b/giu, "apni")
    .replace(/\b(?:hamara|humara|mera)\b/giu, "apna").replace(/\b(?:Logo|Website|Video|Poster|Banner|Online|App)\b/gu, (word) => word.toLowerCase());
}

export interface Dates { wanted?: string | undefined; event?: string | undefined }

/** "So you need ... " or "Toh aapko ... chahiye". Empty when there is nothing to repeat. */
export function readBack(brief: Brief, superseded: ReadonlySet<string>, date: Dates): string {
  const source = brief.source;
  const brings = clientBrings(source);
  const words = named(brief, superseded);
  const { main, used } = words;
  // "plus order" is half a thought.
  const extras = words.extras.map((extra) => /^(?:an? )?orders?$/iu.test(extra) ? "online ordering" : extra);
  const open = openWords(source, main, used, brief.items.filter(({ type }) => type === "deadline").flatMap(({ evidence }) => evidence));
  const answered = (id: string, text: string) => brief.items.some((item) => item.answers?.some((a) => a.decisionId === id && a.text === text));
  const send = [...new Set(brings.send)];
  if (!send.length && answered("content.who", "I will send them")) send.push("the text and photos");

  if (isHinglish(source)) {
    const needs = brief.items.filter((item) => !notNamed.has(item.type) && item.type !== "content" && item.label !== "missing" && !superseded.has(item.id));
    const named = [...new Set(needs.flatMap((item) => mentionsIn(source, item).map((span) => hinglishPhrase(source, span))).filter(Boolean))]
      .filter((phrase) => !sizeOnly.test(phrase));
    // A summary with a raw piece of their sentence in it is worse than none.
    if (named.some((phrase) => fragment.test(phrase) || phrase.split(/\s+/u).length > 8)) return "";
    const things = named;
    const day = date.wanted?.replace(/^(?:by|on)\s+/iu, "");
    const when = [day && (/^before\s/iu.test(day) ? day.replace(/^before\s+/iu, "") + " se pehle" : day + " tak"), open.hurry.length && quoted(open.hurry, "aur")];
    const parts = [things.length ? ["aapko", listOf(things, "aur"), ...when.filter(Boolean), "chahiye"].join(" ") : ""];
    if (open.look.length || open.something.length) parts.push("style " + quoted([...open.look, ...open.something], "aur"));
    if (brings.hasLogo) parts.push("logo aapke paas hai");
    if (send.length) parts.push(listOf(send, "aur") + " aap bhejenge");
    if (date.event) parts.push(date.event);
    const said = parts.filter(Boolean);
    return said.length ? "Toh " + (said.length < 2 ? said[0] : said.slice(0, -1).join(", ") + ", aur " + said.at(-1)) + "." : "";
  }

  const extra = main.length ? details(source, used) : [];
  if (extra.length) main[main.length - 1] += ", " + extra.join(", ");
  const parts: string[] = [];
  let work = listOf(main);
  if (extras.length) work = work ? work + ", plus " + listOf(extras) : listOf(extras);
  // "Something catchy" describes the work, so it stays beside it.
  if (open.something.length) work += (work ? ", " : "") + "something " + quoted(open.something);
  // The date belongs to the work: "a logo, ready by 20 January", never "and ready".
  if (work && date.wanted) work += ", ready " + date.wanted;
  if (work) parts.push("you need " + work);
  if (open.look.length) parts.push("you’d like it " + quoted(open.look));
  if (open.hurry.length) parts.push("you need it " + quoted(open.hurry));
  if (date.wanted && !work) parts.push("you need it ready " + date.wanted);
  if (date.event) parts.push(date.event);
  // What they bring comes last, after an "and".
  const theirs = parts.length;
  if (brings.hasLogo && !main.some((text) => /\blogo\b/iu.test(text))) parts.push("you already have a logo");
  if (brings.write.length) parts.push("you’ll write " + listOf(brings.write));
  if (send.length) parts.push("you’ll send " + listOf(send));
  if (answered("content.who", "Please make them")) parts.push("you’d like me to make the text and photos");
  const all = [...parts.slice(0, theirs), listOf(parts.slice(theirs))].filter(Boolean);
  const said = all.length < 2 ? all[0] : all.slice(0, -1).join(", ") + ", and " + all.at(-1);
  return said ? "So " + said + "." : "";
}


