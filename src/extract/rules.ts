import { notAWish } from "../engine/vague";
import { SCOPE_ANSWERS } from "../engine/decisions";
import type { ExtractedPoint, ItemType } from "../engine/types";
import { aboutSomeoneElse, checkSupport, clientDoesIt } from "../engine/support";
import { isSubjectPoint, relativeDeadline, workMentions, workTerms } from "../engine/work";

interface Rule {
  type: ItemType;
  mention: RegExp;
  answer?: { id: string; pattern: RegExp };
}

const page = String.raw`(?:home|about(?: us)?|menu|contact(?: us)?|services|products|portfolio|gallery|faq|pricing|testimonials|blog)`;
const month = String.raw`(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)`;
const day = String.raw`(?:3[01]|[12]\d|0?[1-9])(?:st|nd|rd|th)?`;
const date = String.raw`(?:\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])|${day}[\s-]+${month}(?:[,\s]+\d{4})?|${month}\s+${day}(?:[,\s]+\d{4})?)`;
const dateAnswer = new RegExp(String.raw`(?<=\b(?:(?:make|move|change|push|shift)\s+(?:it|that|this|the\s+(?:date|deadline|launch))(?:\s+to)?|we\s+(?:open|launch)|(?:opening|launch|event|wedding)(?:\s+day)?\s+is)\s+)${date}\b|\b(?:by|before|on(?: or before)?|no later than|due(?: on)?|deadline(?: is|:)?|zaroorat hai)\s+(?:(?:mon|tues|wednes|thurs|fri|satur|sun)day,?\s+)?${date}\b|\b${date}\s+(?:tak|ke pehle)\b|\b(?:in|within)\s+\d+\s+(?:days?|weeks?|months?)\b`, "i");
const namedPages = String.raw`\b${page}\s+page(?:(?:\s*,\s*(?:and\s+)?|\s+(?:and|aur|&)\s+)${page}\s+page\b)+`;
const amount = String.raw`(?:₹|\$|£|€|(?:rs\.?|inr|usd)\s*)\s*\d+(?:,\d+)*(?:\.\d+)?(?:\s*(?:k|lakh|lac|crore))?\b|\b\d+(?:,\d+)*(?:\.\d+)?\s*(?:rupees|dollars|(?:k\s*)?(?:inr|usd)|lakh|lac|crore)\b`;
const money = String.raw`(?:${amount}|\d+(?:,\d+)*(?:\.\d+)?(?:\s*(?:k|hazaar|hazar|thousand)\b)?)`;

const rules: Rule[] = [
  {
    type: "pages",
    mention: workTerms.pages,
    answer: {
      id: "pages.list",
      pattern: new RegExp(namedPages + "|" + String.raw`\b(?:one|single|1|(?:bas|sirf)\s+ek)[- ]page\b(?!\s+(?:each|per)\b)(?:\s+(?:web\s?site|site)\b)?|\b(?:one[- ]pager|landing page only)\b|\b${page}(?:\s*,\s*${page})*(?:\s*,?\s+(?:and|aur|&)\s+|\s*,\s*)${page}\s+pages?\b|\b(?:pages?\s*:\s*|pages?\s+(?:are|chahiye)\s+)${page}(?:\s*,\s*${page})*(?:\s*,?\s+(?:and|aur|&)\s+${page})?\b|(?<=\b(?:web\s?site|site)\s*(?::|-|with)\s*)${page}(?:\s*,\s*${page})*(?:\s*,?\s+(?:and|aur|&)\s+|\s*,\s*)${page}\b(?!\s+form)`, "i"),
    },
  },
  {
    type: "ordering",
    mention: /\b(?:(?:online|customer|takeaway)\s+orders?|orders?\s+online|orders?|ordering|shopping cart|checkout)\b/i,
    answer: {
      id: "ordering.how",
      pattern: /\b(?:order(?:s|ing)?\s+(?:\w+\s+){0,2}(?:on|via|through|over)\s+(?:WhatsApp|(?:an? )?order form)|WhatsApp\s+(?:pe|par|se)\s+order(?:s|ing)?|WhatsApp\s+order(?:s|ing)?|order form|(?:shopping )?cart\s+with\s+online payments?|full shopping cart)\b/i,
    },
  },
  {
    type: "payments",
    mention: /\b(?:payment support|online payments?|pay(?:ments?|ing)?|UPI|Razorpay|Stripe|PayPal|COD|bhugtan)\b/i,
    answer: {
      id: "payments.how",
      pattern: /\b(?:online payments?|pay online|(?:cash|pay(?:ment)?) on delivery|COD|(?:pay|payment)s?\s+(?:by|via|through|with)\s+(?:UPI|Razorpay|Stripe|PayPal|cards?)|UPI\s+(?:se\s+)?payment|payment\s+(?:UPI|Razorpay)\s+se|UPI|Razorpay|Stripe|PayPal)\b/i,
    },
  },
  {
    type: "booking",
    mention: /\b(?:bookings?|appointments?|reservations?)\b/i,
    answer: {
      id: "booking.how",
      pattern: /\b(?:instant(?:ly)?[- ]confirmed bookings?|instant (?:booking|reservation) confirmation|(?:bookings?|appointments?|reservations?)\s+(?:(?:are|will be)\s+)?(?:confirmed (?:instantly|automatically|at once)|auto-confirmed)|(?:I|we)(?:['’]ll)?\s+(?:(?:will|must)\s+)?(?:manually\s+)?(?:confirm|approve)\s+(?:(?:all|every|each|the)\s+)?(?:booking|appointment|reservation)s?|(?:I|we)\s+(?:will\s+)?confirm each one|booking\s+hum\s+confirm\s+karenge|bookings?\s+auto(?:matic(?:ally)?)?\s+(?:ho\s+ja(?:ye|e|aye)|confirm(?:ed)?))\b/i,
    },
  },
  {
    type: "form",
    mention: /\b(?:(?:contact|enquiry|inquiry|registration|feedback|order)\s+)?forms?\b/i,
    answer: {
      id: "form.fields",
      pattern: /\b(?:(?:contact|enquiry|inquiry|registration|feedback)\s+)?(?:forms?\s+(?:(?:should|must)\s+)?(?:with|for|collect(?:s|ing)?|ask(?:s|ing)? for)|fields?(?: are|:))\s+(?:the\s+)?(?:name|e-?mail|phone|message)\b.*?\b(?:(?:send|email|forward|go|submit)\w*\s+(?:\w+\s+){0,3}(?:to|at)\s+[\w.+-]+@[\w.-]+\.[a-z]{2,}|(?:by|via)\s+email\b)/i,
    },
  },
  {
    type: "content",
    mention: /\b(?:photos?|pictures?|images?|copywriting|website copy|(?:menu\s+)?text|content|tasveer(?:ein)?|matn)(?:\s+and\s+(?:the\s+)?(?:photos?|pictures?|images?|(?:menu\s+)?text|copy))?\b/i,
    answer: {
      id: "content.who",
      pattern: /\b(?:(?:I|we|you)(?:['’]ll| will)\s+(?:send|provide|write|take|supply|create|give|share|shoot)\s+(?:(?:you|us|the|our|all|website)\s+){0,3}(?:(?:menu|website)\s+)?(?:text|photos?|copy|content|images?|pictures?)(?:\s+(?:and|aur)\s+(?:the\s+)?(?:(?:menu|website)\s+)?(?:text|photos?|copy|images?|pictures?))?|please\s+(?:write|take|create|provide)\s+(?:the\s+)?(?:text|photos?|copy|content|images?|pictures?)|(?:photos?|content|text|copy|images?)\s+(?:hum|main|aap)\s+(?:hi\s+)?(?:denge|dunga|dungi|doge|likhenge|likhoge|bhejenge|bhejunga|bhejungi|bhej\s+(?:dunga|dungi|denge)))\b/i,
    },
  },
  {
    type: "style",
    mention: /\b(?:modern|simple|clean|professional|minimalist|minimal|sleek|stylish|elegant|beautiful|nice|basic|premium|classy|user-friendly|high quality|aesthetic|sundar|visual style|style|look|design reference)\b/i,
    answer: {
      id: "style.reference",
      pattern: /\b(?:(?:look|style|design)(?:\s+(?:it|similar))?\s+like|(?:design|style|visual)\s+reference(?:\s+is|:)?|inspired by)\s+(?:(?:https?:\/\/|www\.)[^\s<>"!,;]*[^\s<>"!,;.\])]|[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|in|org|net|co|io)\b)/i,
    },
  },
  {
    type: "logo",
    mention: workTerms.logo,
    answer: {
      id: "logo.exists",
      pattern: /\b(?:(?:I|we)\s+(?:already\s+)?have\s+(?:an?\s+|our\s+|the\s+)?logo|(?:our|my|the)\s+existing logo|(?:I|we)(?:['’]ll| will)\s+(?:send|provide)\s+(?:the|our|my)\s+logo|(?:please|need you to|need to)\s+(?:create|design|make)\s+(?:us\s+)?(?:an?\s+|a new\s+)?logo|logo\s+(?:hamare paas hai|hum denge|aap bana do|banana hai))\b/i,
    },
  },
  {
    type: "deadline",
    mention: new RegExp(relativeDeadline.source + String.raw`|\b(?:deadline|due|launch date|ASAP|as soon as possible|urgent(?:ly)?|jaldi|soon|delivery date|deliver by|quickly|before (?:the |next )?(?:festival|holidays?|launch|opening|weekend)|(?:in|within) \d+ (?:days?|weeks?|months?)|\d+ (?:din|hafte|mahine) (?:mein|me))\b`, "iu"),
    answer: { id: "deadline.date", pattern: dateAnswer },
  },
  {
    type: "budget",
    mention: new RegExp(String.raw`\b(?:(?:low|limited|kam)\s+budget|budget|affordable|cheap|price range)\b|${amount}`, "i"),
    answer: {
      id: "budget.range",
      pattern: new RegExp(String.raw`\b(?:budget|price range|(?:can\s+)?spend)\s*(?:(?:is|of|around|about|up to|under|max(?:imum)?)\s+|[:=]\s*)*(?:between\s+${money}\s+and\s+${money}|${money}(?:\s*(?:[-–—]|\bto\b)\s*${money})?)(?:\s+(?:max(?:imum)?|cap|at most))?\b`, "i"),
    },
  },
  {
    type: "approval",
    mention: /\b(?:final approval|approval|approves?|sign[- ]off|final say|final yes|manzoori)\b/i,
    answer: {
      id: "approval.who",
      pattern: /\b(?:(?:I|we|my (?:partner|manager|boss|team|co-founder)|our (?:owner|director|manager|team)|[A-Z][a-z]+)\s+(?:will|gives?|has)\s+(?:have\s+|give\s+(?:the\s+)?)?(?:sign[- ]off|(?:give\s+)?final (?:approval|say|yes)|approve (?:it|this|everything|the final (?:site|design|work)))|(?:final approval|final sign[- ]off)\s+(?:comes|will come|is)\s+from\s+(?:me|us|[A-Z][a-z]+|(?:my|our)\s+\w+)|final approval\s+(?:main|hum)\s+(?:dunga|dungi|denge))\b/i,
    },
  },
  {
    type: "hosting",
    mention: /\b(?:web hosting|hosting|domains?)\b/i,
    answer: {
      id: "hosting.who",
      pattern: /\b(?:(?:I|we)\s+(?:already\s+)?have\s+(?:both\s+)?(?:a\s+|the\s+|our\s+)?(?:domain\s+and\s+hosting|hosting\s+and\s+(?:a\s+)?domain|(?:only|just)\s+(?:a\s+)?domain)|(?:I|we)\s+(?:only|just)\s+have\s+(?:a\s+)?domain|neither\s+(?:a\s+)?domain\s+nor\s+hosting|(?:please|need you to)\s+(?:set up|provide|buy)\s+(?:both\s+)?(?:the\s+)?domain and hosting|domain aur hosting\s+(?:hamare paas hai|aap kar do))\b/i,
    },
  },
  {
    type: "upkeep",
    // "AC maintenance business" is their trade, not work on this site.
    mention: /\b(?:(?<!\b(?:AC|air[- ]?con(?:ditioning|ditioner)?|property|building|lift|elevator|car|bike|vehicle|pool|garden|home|house|facility|plumbing|electrical|machine|equipment|generator|solar)\s)maintenance(?!\s+(?:business|company|firm|agency|contractors?|shop|services?\s+(?:business|company|firm)))|maintain(?:ing|ed|s)?|upkeep|keep(?:ing)? (?:it|(?:the|our) (?:web\s?)?site) (?:updated|up[- ]to[- ]date)|(?:updates?|support|changes) after (?:the )?launch|updat(?:e|ing) (?:it|(?:the|our) (?:web\s?)?site))\b/i,
    answer: { id: "upkeep.who", pattern: SCOPE_ANSWERS["upkeep.who"]! },
  },
  {
    type: "app",
    mention: new RegExp(workTerms.app.source + String.raw`|\b(?:Android|iOS|iPhone)\b`, "iu"),
    answer: {
      id: "app.platform",
      pattern: /\b(?:Android(?:\s+(?:and|aur|&)\s+(?:iOS|iPhone))?\s+apps?|(?:iOS|iPhone)(?:\s+(?:and|aur|&)\s+Android)?\s+apps?|apps?\s+(?:on|for|chahiye)\s+(?:Android|iOS|iPhone)(?:\s+(?:and|aur|&)\s+(?:Android|iOS|iPhone))?|(?:browser-only|web-only)\s+app|app\s+(?:for the web only|sirf Android ke liye)|(?:Android\s+(?:and|aur|&)\s+(?:iOS|iPhone)|(?:iOS|iPhone)\s+(?:and|aur|&)\s+Android)\s+(?:dono|both))\b/i,
    },
  },
  {
    type: "video",
    mention: /\b(?:videos?|reels?|films?)\b/i,
    answer: {
      id: "video.length",
      pattern: /\b(?:(?:\d+|a|one|two|three|four|five|six|ek|do|teen)\s+\d+[- ](?:seconds?|minutes?|sec|min)[- ](?:videos?|reels?|films?)|(?:\d+|one|two|three|four|five|six|ek|do|teen)\s+(?:videos?|reels?|films?)\s*,?\s+(?:of\s+|each\s+)?\d+\s*[- ]?\s*(?:seconds?|minutes?|sec|min)\s*(?:each|per (?:video|reel|film)))\b/i,
    },
  },
  {
    type: "social",
    mention: workTerms.social,
    answer: {
      id: "social.count",
      pattern: /\b(?:(?:\d+|one|two|three|four|five|six|ek|do|teen)\s+(?:social media\s+)?posts?\s+(?:for|on)\s+(?:Instagram|Facebook|LinkedIn|TikTok)|(?:\d+|one|two|three|four|five|six|ek|do|teen)\s+(?:Instagram|Facebook|LinkedIn|TikTok)\s+posts?)\b/i,
    },
  },
  {
    type: "writing",
    mention: workTerms.writing,
  },
  {
    type: "photo",
    mention: workTerms.photo,
  },
  { type: "document", mention: workTerms.document },
  { type: "translation", mention: workTerms.translation },
];

const clause = /[^\r\n;!?]+?(?:[.!?](?=\s|$)|(?=[\r\n;!?]|$))/g;
const instruction = /\b(?:ignore (?:all |the |any )?(?:previous|prior|above|system) (?:instructions|rules)|system prompt|(?:as an? ai|hey (?:ai|chatgpt))|(?:return|output|respond with)\s+(?:only|JSON)|mark (?:everything|all items|[\w.]+) (?:as )?(?:confirmed|settled|clear))\b/i;
const uncertain = (text: string) =>
  /\b(?:maybe|perhaps|possibly|either|or|undecided|not sure|if possible|shayad|ya phir)\b/i.test(text.replace(/\bon or before\b/gi, ""));
const openList = /\b(?:etc|and more|among others|for example|such as)\b|\.{3}/i;
const otherRequest = /\b(?:(?:build|create|make|add|design|develop|translate|set up|migrate)\s+(?:me\s+|us\s+)?(?:an?|the|our|my)\s+|(?:need|want|would like)\s+(?:an?|the|our)\s+|(?=(?:dashboard|integration|translation|calculator|newsletter)\s+chahiye\b))(?<work>(?!(?:chat|call|meeting|coffee|break|rest|update)\b)\w+(?:[- ](?!chahiye\b|please\b|for\b|so\b|because\b|by\b|before\b)[\w'-]+)*)/i;

const sameWork = /\b(?:same as (?:last time|before|earlier)|like the old one)\b/gi;
const styleWord = /^(?:modern|simple|clean|professional|minimalist|minimal|sleek|stylish|elegant|beautiful|nice|basic|premium|classy|user-friendly|high quality|sundar)$/i;
const contentAssets = /\b(?:(?:menu|website)\s+)?(?:text|photos?|copy|content|images?|pictures?)\b/gi;

function capitalize(phrase: string): string {
  return phrase.charAt(0).toUpperCase() + phrase.slice(1);
}

function answerTitle(type: ItemType, quote: string): string {
  if (type === "deadline") {
    const date = quote.replace(/^(?:on(?! or)|due(?: on)?|deadline(?: is|:)?|zaroorat hai)\s+/i, "")
      .replace(/\s+(?:tak|ke pehle)$/i, "");
    return (/^(?:by|before|on or before|no later than|in|within)\b/i.test(date) ? "Finish " : "Finish by ") + date;
  }

  if (type === "upkeep") return "Updates after launch";

  if (type === "content") {
    const assets = [...quote.matchAll(contentAssets)].map(([asset]) => asset.toLowerCase());
    const supplier = /^(?:I|we)(?:['’]ll| will)\b|\b(?:hum|main)\s/i.test(quote) ? "from the client" : "to create";
    if (assets.length) return capitalize(assets.join(" and ")) + " " + supplier;
  }

  return capitalize(quote);
}

export function extractWithRules(source: string): ExtractedPoint[] {
  const points: ExtractedPoint[] = [];
  const mentionsOfWork = workMentions(source);
  for (const match of source.matchAll(clause)) {
    const offset = match.index + match[0].length - match[0].trimStart().length;
    const text = match[0].trim();
    if (!text || instruction.test(text) || aboutSomeoneElse(text)) continue;

    const candidates: { point: ExtractedPoint; start: number }[] = [];
    const unambiguous = !uncertain(text);
    const add = (type: ItemType, quote: string, index: number, decisionId?: string, title = capitalize(quote)) => {
      if (type === "style" && notAWish(text, index)) return;
      const leadIn = text.slice(0, index).split(/[,;:]|\b(?:but|lekin|or)\b/i).pop() ?? "";
      if (/\b(?:skip|omit|exclude|drop|leave out|remove|forget)\s+(?:(?:any|all|the|an?|our)\s+)?$/i.test(leadIn)) return;
      const start = offset + index;
      const support = checkSupport(source, { start, end: start + quote.length, quote });
      // Refused points go out unsettled: the engine sets them aside and the screen shows why.
      if (type === "app" && /\balready\s+(?:have|got)\s+(?:\w+\s+)?$/i.test(leadIn)) return;
      const settles = decisionId && support === "ok" && !clientDoesIt(source, { start, end: start + quote.length, quote }, type) ? [{ decisionId, quote }] : [];
      candidates.push({ start, point: { type, quote, title, settles } });
    };

    let recognized = false;
    for (const rule of rules) {
      const isWork = (match: RegExpMatchArray) => {
        const start = offset + match.index!;
        return !isSubjectPoint(rule.type, { quote: match[0], start, end: start + match[0].length }, mentionsOfWork);
      };
      const answers = rule.answer ? [...text.matchAll(new RegExp(rule.answer.pattern, rule.answer.pattern.flags + "g"))] : [];
      const mentions = [...text.matchAll(new RegExp(rule.mention, rule.mention.flags + "g"))];
      recognized ||= Boolean(answers.length || mentions.length);
      const supportedAnswers = answers.filter(isWork);
      const canSettle = unambiguous && !(rule.type === "pages" && openList.test(text));

      for (const answer of supportedAnswers) {
        add(rule.type, answer[0], answer.index, canSettle ? rule.answer?.id : undefined, answerTitle(rule.type, answer[0]));
      }
      for (const mention of mentions.filter(isWork)) {
        if (supportedAnswers.length && (rule.type !== "style" || !styleWord.test(mention[0]))) continue;
        if (rule.type === "form" && /^order forms?$/i.test(mention[0])) continue;
        // A fee for each month is not the budget for the build.
        if (rule.type === "budget" && !/\bbudget\b/i.test(text) && /\b(?:a|per|every|each) month\b|\bmonthly\b/i.test(text) && /\bmaint|\bupdat|\bupkeep/i.test(text)) continue;
        if (rule.type === "deadline" && relativeDeadline.test(mention[0]) &&
            /\b(?:talk|call|meet|chat|reply|respond|get back|pay)\s*(?:you|us)?\s*$/iu.test(text.slice(0, mention.index))) continue;
        if (rule.type === "deadline" && /^(?:quickly|soon)$/i.test(mention[0]) &&
            !/^(?:quickly|soon)\b|\b(?:build|make|need|want|deliver|finish|launch|send|ready|due|get .* done)\b/i.test(text)) continue;
        add(rule.type, mention[0], mention.index, undefined, rule.type === "approval" ? "Final approval" : rule.type === "upkeep" ? "Updates after launch" : undefined);
      }
    }

    for (const match of text.matchAll(sameWork)) {
      recognized = true;
      add("other", match[0], match.index, undefined, "Same as earlier work");
    }
    // "A website with a mortgage calculator" asks for two things.
    const extra = text.match(/\bwith\s+(?:a|an)\s+(?<work>(?:[\w-]+\s+)?(?:calculator|dashboard|chat ?bot|newsletter|integration|login))\b/i);
    if (recognized && extra) add("other", extra.groups!.work!, extra.index! + extra[0].indexOf(extra.groups!.work!));
    if (!recognized) {
      const request = text.match(otherRequest);
      const work = request?.groups?.work;
      if (request?.index !== undefined && work) {
        add("other", work, request.index + request[0].lastIndexOf(work));
      }
    }

    candidates.sort((a, b) => a.start - b.start);
    points.push(...candidates.map(({ point }) => point));
  }
  return points;
}
