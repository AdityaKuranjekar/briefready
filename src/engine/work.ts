import { aboutSomeoneElse, checkSupport, clientDoesIt, overlaps } from "./support";
import type { ItemType, Span } from "./types";

/** These terms name deliverables. A platform on its own is a destination or a constraint. */
export const workTerms = {
  pages: /\b(?:web\s?sites?|websiets?|microsites?|webpages?|landing pages?|one[- ]pagers?|pages?|sites?)\b/iu,
  app: /\b(?:(?:Android|iOS|iPhone|mobile|web)[- ]+)?apps?\b|\bap(?=\s+chah(?:i)?ye\b)/iu,
  logo: /\b(?:logos?|lgo|branding|brand identity|posters?|flyers?|brochures?|packaging designs?|graphic designs?|UI designs?|design work|labels?|banners?|pamphlets?|business cards?|visiting cards?)\b/iu,
  video: /\b(?:videos?|reels?|films?)\b/iu,
  social: /\b(?:social(?: media)?(?: posts?| management)?|(?:Instagram|Insta|Facebook|LinkedIn|TikTok) posts?|posts?)\b/iu,
  writing: /\b(?:articles?|articals?|blog posts?|blog writing|copywriting|(?:website|web|marketing|product) copy|write (?:the |some )?copy|(?:video )?scripts?|press releases?|product descriptions?)\b/iu,
  photo: /\b(?:product (?:photos?|pictures?|pics?)|photo[- ]?shoots?|photograph(?:s|y|ing|ed)?|photos?|pictures?|pics?|images?|tasveer(?:e?in)?)\b/iu,
  document: /\b(?:(?:(?:pitch|slide|sales) )?decks?|pr(?:e)?sentations?|slides?|powerpoints?|reports?|handbooks?|manuals?|documents?|(?:word|pdf) files?)\b/iu,
  translation: /\b(?:translat(?:e[ds]?|ing|ions?|ons?))\b/iu,
  other: /\b(?:audits?|consulting|calculators?|integrations?|integrashun|dashboards?|chat ?bots?)\b/iu,
};

type WorkMention = Span & { type: ItemType; subject: boolean; inSubjectList: boolean };

const webFeatures = {
  ordering: /\b(?:order forms?|online orders?|ordering|orders?|shopping cart|checkout)\b/iu,
  payments: /\b(?:online payments?|payments?|UPI|Razorpay|Stripe|PayPal|COD)\b/iu,
  booking: /\b(?:bookings?|appointments?|reservations?)\b/iu,
  form: /\b(?:(?:contact|enquiry|inquiry|registration|feedback)\s+)?forms?\b/iu,
  hosting: /\b(?:web hosting|hosting|domains?)\b/iu,
};
const termsByType = { ...workTerms, ...webFeatures };

const workBoundary = /[;!?\n]+|[.]\s+/gu;
const conjunction = /[,/&]|\b(?:and|aur|plus|also|but|lekin|then)\b/iu;
const explicitRequest = /\b(?:needs?|want|please|build|develop|(?:re)?design|make|create|write|draft|edit|cut|format|lay out|shoot|take|capture|click|photograph(?:ing|ed)?|translat\w*|chah(?:i)?ye|(?:ba?n[an]\w*|likh\w*|kheench\w*|khich\w*))\b/iu;
const contextOnly = /\b(?:already\s+(?:have|got)|existing|current|went live|we\s+(?:have|launched)|(?:I|we)(?:['’]ll| will)\s+(?:send|share|provide|supply))\b/iu;
const assetVerb = /\b(?:send|share|provide|supply|attach|use|ready|denge|bhej\w*)\b/iu;
/** “We'll send the clips and the logo”: everything after the verb is supplied, until a new request starts. */
const suppliedList = /\b(?:I|we)(?:['’]ll| will)\s+(?:send|share|provide|supply)\b([^]*)$/iu;
const photoAction = /\b(?:take|shoot|capture|click|photograph(?:ing|ed)?|kheench\w*|khich\w*)\b/iu;
const genericPhoto = /^(?:photos?|pictures?|pics?|images?|tasveer(?:e?in)?)$/iu;
const subjectLink = /\b(?:for|about|of|from|on|using|in|pe|par|featuring|covering|compar(?:e|ing)|showing|with screenshots from)\b/iu;
const coordinated = /^\s*(?:,\s*)?(?:and|aur|&|with|or)\s+(?:(?:our|the|my|your)\s+)?$/iu;
const translationReview = /\b(?:review|check|proofread|approve)(?:s|ed|ing)?\s+(?:(?:the|our|your)\s+)?$/iu;
const eventQualifier = /^\s+(?:launch(?:es|ing)?|opening|release|relaunch)\b/iu;
const existingWork = /^\s+(?:is|are|went)\s+(?:already\s+)?(?:live|ready|done|finished)\b/iu;

/** Keep spans so the rules and model validation can tell two mentions of the same word apart. */
export function workMentions(source: string): WorkMention[] {
  const mentions: WorkMention[] = [];
  let previousJob: WorkMention | undefined;
  let start = 0;
  for (const boundary of [...source.matchAll(workBoundary), { index: source.length, 0: "" }]) {
    const end = boundary.index;
    const line = source.slice(start, end);
    const matches = (Object.entries(termsByType) as [ItemType, RegExp][]).flatMap(([type, terms]) =>
      [...line.matchAll(new RegExp(terms.source, terms.flags + "g"))].map((match) => ({
        type, quote: match[0], start: match.index, end: match.index + match[0].length,
      }))).sort((a, b) => a.start - b.start || b.end - a.end);
    for (const match of matches) {
      const before = line.slice(0, match.start);
      const lead = before.split(conjunction).at(-1) ?? "";
      const after = line.slice(match.end).split(conjunction)[0] ?? "";
      const covered = matches.some((other) => other.start <= match.start && other.end >= match.end &&
        (other.start < match.start || other.end > match.end));
      const neighborIsWork = (other: typeof match) => !eventQualifier.test(line.slice(other.end)) &&
        !matches.some((entry) => entry.start <= other.start && entry.end >= other.end &&
          (entry.start < other.start || entry.end > other.end));
      const earlier = matches.filter((other) => other.end <= match.start && neighborIsWork(other)).at(-1);
      const later = matches.find((other) => other.start >= match.end && neighborIsWork(other));
      const sinceEarlier = earlier ? line.slice(earlier.end, match.start) : "";
      const untilLater = later ? line.slice(match.end, later.start) : "";
      const service = (entry: typeof match | undefined) =>
        entry?.type === "translation" || entry?.type === "other" && /^audit$/iu.test(entry.quote);
      const forwardObject = service(earlier) && !conjunction.test(sinceEarlier) &&
        !explicitRequest.test(sinceEarlier) && !/\bwith\b/iu.test(sinceEarlier);
      const reverseObject = service(later) && !conjunction.test(untilLater) &&
        /^\s*(?:(?:ka|ki|ke|ko|needs?|to be|should be|must be|is to be|please|can you|could you|into|to|mein|in|[\p{L}]+)(?:\s+|$))*$/iu.test(untilLater) &&
        !/\b(?:for|about|with|from|of)\b/iu.test(untilLater);
      // "A website for our clinic with appointment booking" asks for the booking too.
      const askedFeature = Object.hasOwn(webFeatures, match.type) && (earlier?.type === "pages" || earlier?.type === "app") &&
        /\bwith\s+(?:(?:an?|the|online|appointment|table|UPI)\s+){0,3}$/iu.test(sinceEarlier);
      const followsWork = Boolean(!askedFeature && earlier && !conjunction.test(sinceEarlier) && !explicitRequest.test(sinceEarlier) &&
        (forwardObject || subjectLink.test(sinceEarlier)));
      const qualifiesWork = Boolean(later && !conjunction.test(untilLater) && (
        /\b(?:ke\s+(?:liye|baare\s+me(?:in)?)|ka|ki|ke|pe|par)\b/iu.test(untilLater) ||
        later.type !== match.type && /^(?:\s*[-–—]?\s*|\s+(?:launch|release)\s+)$/iu.test(untilLater)));
      const incidental = Object.hasOwn(workTerms, match.type) && contextOnly.test(lead) &&
        !explicitRequest.test(lead.replace(contextOnly, ""));
      const suppliedTail = before.match(suppliedList)?.[1];
      const inSuppliedList = suppliedTail !== undefined && !explicitRequest.test(suppliedTail + " " + after) &&
        !/\b(?:when|once|if|after|for)\b/iu.test(suppliedTail);
      const photoContext = lead + " " + after;
      const assetList = /^\s*(?:,|and|aur|&)\s+(?:(?:the|our)\s+)?(?:text|copy|content)\b/iu.test(line.slice(match.end));
      const suppliedPhoto = match.type === "photo" && (assetVerb.test(photoContext) ||
        genericPhoto.test(match.quote) && (assetList || !explicitRequest.test(photoContext))) && !photoAction.test(lead);
      const documentDetail = /^(?:slides?|pages?)$/iu.test(match.quote) && earlier?.type === "document" &&
        !/\b(?:and|aur|plus|also|another|separate)\b/iu.test(sinceEarlier) &&
        /\b(?:\d+|one|two|three|four|five|six|ek|do|teen)[- ]*$/iu.test(sinceEarlier);
      // In "a 16 page brochure" the pages are a size, not a website.
      const pageSize = /^page$/iu.test(match.quote) && /\d[\s-]*$/u.test(before) &&
        /^\s+(?:[\p{L}-]+\s+){0,2}(?:brochure|booklet|catalogue|catalog|report|magazine)\b/iu.test(line.slice(match.end));
      const previous = mentions.at(-1);
      const sameTrade = previousJob?.type === match.type && ["video", "social", "writing", "document"].includes(match.type);
      const documentPages = (previousJob?.type === "document" || previousJob?.type === "translation") && match.type === "pages" && /^pages?$/iu.test(match.quote);
      const countedDetail = previousJob && previousJob.end < start && (sameTrade || documentPages) &&
        /^\s*(?:(?:about|around|roughly|approx(?:imately)?|kareeb|lagbhag)\s+)?(?:\d+|one|two|three|four|five|six|ek|do|teen)\s+$/iu.test(before) &&
        !explicitRequest.test(after);
      const joinsSubject = Boolean(previous?.inSubjectList && previous.start >= start &&
        (coordinated.test(source.slice(previous.end, start + match.start)) ||
          /^\s+$/u.test(source.slice(previous.end, start + match.start))) && !explicitRequest.test(after));
      // "24 pages" with no site or page name anywhere is the size of something else.
      const bareSize = /^pages?$/iu.test(match.quote) && /\d[\s-]*$/u.test(before) &&
        !/\b(?:web\s?sites?|web\s?pages?|sites?|landing|home|about|contact|menu|gallery)\b/iu.test(source);
      // "Translate our website, about 20 pages" sizes the translation; it does not ask for pages to be built.
      const translated = /^pages$/iu.test(match.quote) && /\d[\s-]*$/u.test(before) && matches.some((other) => other.type === "translation");
      // "Short clips for social media" names where they go, not a second job.
      const destination = match.type === "social" && /^social media$/iu.test(match.quote) &&
        /\b(?:clips?|cuts|snippets|teasers|graphics)\s+(?:for|on)\s+(?:(?:our|my)\s+)?$/iu.test(before);
      const postingVerb = match.type === "social" && /^post$/iu.test(match.quote) &&
        /^\s+(?:it|them|kar\w*)\b/iu.test(after);
      // "Logo hum denge": they bring it, so it is not work to make.
      const theyGive = (match.type === "logo" || match.type === "photo") &&
        /^\s*(?:(?:hum|main)\s+(?:hi\s+)?(?:de\s?denge|denge|dunga|dungi|bhej\w*))\b/iu.test(line.slice(match.end));
      const subject = theyGive || covered || pageSize || bareSize || translated || destination || followsWork || reverseObject || qualifiesWork || incidental || inSuppliedList || joinsSubject || documentDetail || countedDetail ||
        match.type === "translation" && translationReview.test(lead) ||
        postingVerb || suppliedPhoto || eventQualifier.test(after) || existingWork.test(after) || aboutSomeoneElse(line);
      const mention = { ...match, start: start + match.start, end: start + match.end, subject, inSubjectList: followsWork || joinsSubject };
      mentions.push(mention);
      if (!subject) previousJob = mention;
    }
    // Punctuation at the end of a slice stays outside the term matches.
    start = end + boundary[0].length;
  }
  return mentions;
}

export function isSubjectPoint(type: ItemType, span: Span, mentions: readonly WorkMention[]): boolean {
  if (type === "content") {
    // “Product photos” and “website copy” can be the requested work.
    return mentions.some((mention) => !mention.subject && (mention.type === "photo" || mention.type === "writing") &&
      overlaps(mention, span));
  }
  if (type === "other" && mentions.some((mention) => !mention.subject &&
      (mention.type === "document" || mention.type === "translation") && overlaps(mention, span))) return true;
  const matched = mentions.filter((mention) => mention.type === type && overlaps(mention, span));
  if (type === "logo" && contextOnly.test(span.quote)) return false;
  if (matched.length) return matched.every(({ subject }) => subject);
  if (type === "app" && /\b(?:Android|iOS|iPhone)\b/iu.test(span.quote)) {
    return !mentions.some((mention) => mention.type === "app" && !mention.subject);
  }
  return type === "social" && /^(?:Instagram|Insta|Facebook|LinkedIn|TikTok)$/iu.test(span.quote);
}

export function requestedWork(source: string, mentions: readonly WorkMention[]): Set<ItemType> {
  return new Set(mentions.filter((mention) => Object.hasOwn(workTerms, mention.type) && !mention.subject &&
    !["negated", "corrected"].includes(checkSupport(source, mention)) && !clientDoesIt(source, mention, mention.type))
    .map(({ type }) => type));
}

/** A relative deadline is evidence of intent. It needs a calendar date before it can settle the brief. */
const weekday = String.raw`(?:(?:mon|tues|wednes|thurs|fri|satur|sun)day|somvaar|mangalvaar|shukravaar)`;
const festival = String.raw`(?:diwali|deepavali|holi|eid|christmas|navratri|dussehra|onam|puja|shaadi|shadi)`;
export const relativeDeadline = new RegExp(String.raw`\b${festival}\s+se\s+p[ea]hle\b|\b(?:(?:by|before|on|due|deadline(?: is|:)?|by the end of)\s+(?:(?:this|next|coming)\s+)?${weekday}|(?:(?:by|before|on|due)\s+)?(?:this|next|coming)\s+(?:${weekday}|week(?:end)?|month)|(?:by |before )?end of (?:the |this )?(?:week|month)|${weekday}\s+(?:tak|ke pehle)|(?:by |before )?(?:tomorrow|today|tonight)|(?:kal|agle hafte)\s+tak)\b|(?<!\S)^${weekday}(?=\s*[.!?]?$)`, "iu");

/** "AC maintenance business" is what the client does, not care for this site. */
const tradeCare = /\b(?:AC|air[- ]?con(?:ditioning|ditioner)?|property|building|lift|elevator|car|bike|vehicle|pool|garden|home|house|facility|plumbing|electrical|machine|equipment|generator|solar)\s+maintenance\b|\bmaintenance\s+(?:business|company|firm|agency|contractors?|shop)\b/giu;
export const isTradeCare = (source: string, span: { start: number; end: number }): boolean =>
  [...source.matchAll(tradeCare)].some((match) => match.index < span.end && span.start < match.index + match[0].length);

export const deadlinePressure = /\b(?:ASAP|as soon as possible|urgent(?:ly)?|jaldi|festivals?|wedding(?: season)?|shaadi|shadi|launch(?:es|ing)?|relaunch|opening|diwali|deepavali|holi|eid|christmas|navratri|dussehra|onam|puja)\b/iu;
