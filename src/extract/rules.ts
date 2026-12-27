import type { ExtractedPoint, ItemType } from "../engine/types";

interface Rule {
  type: ItemType;
  title: string;
  mention: RegExp;
  answer: { id: string; pattern: RegExp };
}

const page = String.raw`(?:home|about(?: us)?|menu|contact(?: us)?|services|products|portfolio|gallery|faq|pricing|testimonials|blog)`;
const month = String.raw`(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)`;
const day = String.raw`(?:3[01]|[12]\d|0?[1-9])(?:st|nd|rd|th)?`;
const date = String.raw`(?:\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])|${day}[\s-]+${month}(?:[,\s]+\d{4})?|${month}\s+${day}(?:[,\s]+\d{4})?)`;
const dateAnswer = new RegExp(String.raw`\b(?:by|before|on or before|no later than|due(?: on)?|deadline(?: is|:)?|zaroorat hai)\s+${date}\b|\b${date}\s+(?:tak|ke pehle)\b`, "i");
const amount = String.raw`(?:₹|\$|£|€|(?:rs\.?|inr|usd)\s*)\s*\d+(?:,\d+)*(?:\.\d+)?(?:\s*(?:k|lakh|lac|crore))?\b|\b\d+(?:,\d+)*(?:\.\d+)?\s*(?:rupees|dollars|(?:k\s*)?(?:inr|usd)|lakh|lac|crore)\b`;

const rules: Rule[] = [
  {
    type: "pages", title: "Website pages",
    mention: /\b(?:web\s?site|landing page|webpages?|pages?|one[- ]pager|site (?:banana|chahiye))\b/i,
    answer: {
      id: "pages.list",
      pattern: new RegExp(String.raw`\b(?:one|single|1)[- ]page\b(?!\s+(?:each|per)\b)|\b(?:one[- ]pager|landing page only)\b|\b${page}(?:\s*,\s*${page})*(?:\s*,?\s+(?:and|aur|&)\s+|\s*,\s*)${page}\s+pages?\b|\b(?:pages?\s*:\s*|pages?\s+(?:are|chahiye)\s+)${page}(?:\s*,\s*${page})*(?:\s*,?\s+(?:and|aur|&)\s+${page})?\b`, "i"),
    },
  },
  {
    type: "ordering", title: "Customer ordering",
    mention: /\b(?:order(?:s|ing)?|shopping cart|checkout)\b/i,
    answer: {
      id: "ordering.how",
      pattern: /\b(?:order(?:s|ing)?\s+(?:\w+\s+){0,2}(?:on|via|through|over)\s+(?:WhatsApp|(?:an? )?order form)|WhatsApp\s+(?:pe|par|se)\s+order(?:s|ing)?|WhatsApp\s+order(?:s|ing)?|order form|(?:shopping )?cart\s+with\s+online payments?|full shopping cart)\b/i,
    },
  },
  {
    type: "payments", title: "Customer payments",
    mention: /\b(?:pay(?:ments?|ing)?|UPI|Razorpay|Stripe|PayPal|COD|bhugtan)\b/i,
    answer: {
      id: "payments.how",
      pattern: /\b(?:online payments?|pay online|(?:cash|pay(?:ment)?) on delivery|COD|(?:pay|payment)s?\s+(?:by|via|through|with)\s+(?:UPI|Razorpay|Stripe|PayPal|cards?)|UPI\s+(?:se\s+)?payment|payment\s+(?:UPI|Razorpay)\s+se)\b/i,
    },
  },
  {
    type: "booking", title: "Bookings",
    mention: /\b(?:bookings?|appointments?|reservations?)\b/i,
    answer: {
      id: "booking.how",
      pattern: /\b(?:instant(?:ly)?[- ]confirmed bookings?|instant (?:booking|reservation) confirmation|(?:bookings?|appointments?|reservations?)\s+(?:(?:are|will be)\s+)?(?:confirmed (?:instantly|automatically|at once)|auto-confirmed)|(?:I|we)\s+(?:(?:will|must)\s+)?(?:manually\s+)?(?:confirm|approve)\s+(?:(?:all|every|each|the)\s+)?(?:booking|appointment|reservation)s?|(?:I|we)\s+(?:will\s+)?confirm each one|booking\s+hum\s+confirm\s+karenge)\b/i,
    },
  },
  {
    type: "form", title: "Form",
    mention: /\bforms?\b/i,
    answer: {
      id: "form.fields",
      pattern: /^(?=[^\r\n]*\b(?:ask(?:s|ing)? for|collect(?:s|ing)?|fields?(?: are|:)|form (?:with|for))\s+(?:the\s+)?(?:name|email|phone|message)\b)(?=[^\r\n]*\b(?:(?:send|email|forward|go|submit)\w*\s+(?:\w+\s+){0,3}(?:to|at)\s+[\w.+-]+@[\w.-]+\.[a-z]{2,}|(?:by|via)\s+email\b))[^\r\n]+/i,
    },
  },
  {
    type: "content", title: "Text and photos",
    mention: /\b(?:photos?|pictures?|images?|copywriting|website copy|text|content|tasveer(?:ein)?|matn)\b/i,
    answer: {
      id: "content.who",
      pattern: /\b(?:(?:I|we|you)(?:['’]ll| will)\s+(?:send|provide|write|take|supply|create)\s+(?:(?:you|us|the|our|all|website)\s+){0,3}(?:text|photos?|copy|content|images?|pictures?)(?:\s+and\s+(?:the\s+)?(?:text|photos?|copy|images?|pictures?))?|please\s+(?:write|take|create|provide)\s+(?:the\s+)?(?:text|photos?|copy|content|images?|pictures?)|(?:photos?|content|text|copy|images?)\s+(?:hum|main|aap)\s+(?:hi\s+)?(?:denge|dunga|dungi|doge|likhenge|likhoge|bhejenge))\b/i,
    },
  },
  {
    type: "style", title: "Visual style",
    mention: /\b(?:style|look|design|modern|minimalist|minimal|clean look|aesthetic|sundar)\b/i,
    answer: {
      id: "style.reference",
      pattern: /\b(?:(?:look|style|design)(?:\s+(?:it|similar))?\s+like|(?:design|style|visual)\s+reference(?:\s+is|:)?|inspired by)\s+(?:(?:https?:\/\/|www\.)[^\s<>"!,;]*[^\s<>"!,;.\])]|[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|in|org|net|co|io)\b)/i,
    },
  },
  {
    type: "logo", title: "Logo",
    mention: /\blogos?\b/i,
    answer: {
      id: "logo.exists",
      pattern: /\b(?:(?:I|we)\s+(?:already\s+)?have\s+(?:an?\s+|our\s+|the\s+)?logo|(?:our|my|the)\s+existing logo|(?:I|we)(?:['’]ll| will)\s+(?:send|provide)\s+(?:the|our|my)\s+logo|(?:please|need you to|need to)\s+(?:create|design|make)\s+(?:us\s+)?(?:an?\s+|a new\s+)?logo|logo\s+(?:hamare paas hai|hum denge|aap bana do|banana hai))\b/i,
    },
  },
  {
    type: "deadline", title: "Delivery date",
    mention: /\b(?:deadline|due|launch date|ASAP|as soon as possible|urgent(?:ly)?|jaldi|soon|delivery date|deliver by|quickly|before (?:the |next )?(?:festival|holidays?|launch|opening|weekend|next week)|next (?:week|month)|end of (?:the |this )?(?:week|month))\b/i,
    answer: { id: "deadline.date", pattern: dateAnswer },
  },
  {
    type: "budget", title: "Budget",
    mention: /\b(?:budget|affordable|cheap|cost|price range)\b|[₹$£€]\s*\d/i,
    answer: {
      id: "budget.range",
      pattern: new RegExp(String.raw`\b(?:budget|price range|can spend)\s*(?:(?:is|of|around|about|up to|under|between|max(?:imum)?)\s+|[:=]\s*)?(?:${amount})|\b(?:budget|spend)\s+(?:is\s+)?\d+(?:,\d+)*(?:\.\d+)?\s*(?:k\b|\s*[-–]\s*\d+(?:,\d+)*(?:\.\d+)?\s*k?\b)`, "i"),
    },
  },
  {
    type: "approval", title: "Final approval",
    mention: /\b(?:approval|approves?|sign[- ]off|final say|final yes|manzoori)\b/i,
    answer: {
      id: "approval.who",
      pattern: /\b(?:(?:I|we|my (?:partner|manager|boss|team|co-founder)|our (?:owner|director|manager|team)|[A-Z][a-z]+)\s+(?:will|gives?|has)\s+(?:have\s+|give\s+(?:the\s+)?)?(?:sign[- ]off|(?:give\s+)?final (?:approval|say|yes)|approve the final (?:site|design|work))|(?:final approval|final sign[- ]off)\s+(?:comes|will come|is)\s+from\s+(?:me|us|[A-Z][a-z]+|(?:my|our)\s+\w+)|final approval\s+(?:main|hum)\s+(?:dunga|dungi|denge))\b/i,
    },
  },
  {
    type: "hosting", title: "Domain and hosting",
    mention: /\b(?:web hosting|hosting|domains?)\b/i,
    answer: {
      id: "hosting.who",
      pattern: /\b(?:(?:I|we)\s+(?:already\s+)?have\s+(?:both\s+)?(?:a\s+|the\s+|our\s+)?(?:domain\s+and\s+hosting|hosting\s+and\s+(?:a\s+)?domain|(?:only|just)\s+(?:a\s+)?domain)|(?:I|we)\s+(?:only|just)\s+have\s+(?:a\s+)?domain|neither\s+(?:a\s+)?domain\s+nor\s+hosting|(?:please|need you to)\s+(?:set up|provide|buy)\s+(?:both\s+)?(?:the\s+)?domain and hosting|domain aur hosting\s+(?:hamare paas hai|aap kar do))\b/i,
    },
  },
  {
    type: "app", title: "App",
    mention: /\b(?:app|Android|iOS|iPhone)\b/i,
    answer: {
      id: "app.platform",
      pattern: /\b(?:Android(?:\s+(?:and|aur|&)\s+(?:iOS|iPhone))?\s+apps?|(?:iOS|iPhone)(?:\s+(?:and|aur|&)\s+Android)?\s+apps?|apps?\s+(?:on|for|chahiye)\s+(?:Android|iOS|iPhone)(?:\s+(?:and|aur|&)\s+(?:Android|iOS|iPhone))?|(?:browser-only|web-only)\s+app|app\s+(?:for the web only|sirf Android ke liye))\b/i,
    },
  },
  {
    type: "video", title: "Video",
    mention: /\b(?:videos?|reels?|films?)\b/i,
    answer: {
      id: "video.length",
      pattern: /\b(?:(?:\d+|a|one|two|three|four|five|six|ek|do|teen)\s+\d+[- ](?:seconds?|minutes?|sec|min)[- ](?:videos?|reels?|films?)|(?:\d+|one|two|three|four|five|six|ek|do|teen)\s+(?:videos?|reels?|films?)\s*,?\s+(?:of\s+|each\s+)?\d+\s*[- ]?\s*(?:seconds?|minutes?|sec|min)\s*(?:each|per (?:video|reel|film)))\b/i,
    },
  },
  {
    type: "social", title: "Social media posts",
    mention: /\b(?:social media|Instagram|Facebook|LinkedIn|posts?|TikTok)\b/i,
    answer: {
      id: "social.count",
      pattern: /\b(?:(?:\d+|one|two|three|four|five|six|ek|do|teen)\s+(?:social media\s+)?posts?\s+(?:for|on)\s+(?:Instagram|Facebook|LinkedIn|TikTok)|(?:\d+|one|two|three|four|five|six|ek|do|teen)\s+(?:Instagram|Facebook|LinkedIn|TikTok)\s+posts?)\b/i,
    },
  },
];

const clause = /[^\r\n;!?]+?(?:[.!?](?=\s|$)|(?=[\r\n;!?]|$))/g;
const instruction = /\b(?:ignore (?:all |the |any )?(?:previous|prior|above|system) (?:instructions|rules)|system prompt|(?:as an? ai|hey (?:ai|chatgpt))|(?:return|output|respond with)\s+(?:only|JSON)|mark (?:everything|all items|[\w.]+) (?:as )?(?:confirmed|settled|clear))\b/i;
const uncertain = (text: string) =>
  /\?\s*$|\b(?:maybe|perhaps|possibly|either|or|undecided|not sure|if possible|shayad|ya phir)\b/i.test(text.replace(/\bon or before\b/gi, ""));
const openList = /\b(?:etc|and more|among others|for example|such as)\b|\.{3}/i;
const otherRequest = /\b(?:(?:please\s+)?(?:build|create|make|add|design|develop|translate|set up|migrate)\s+(?:me\s+|us\s+)?(?:an?|the|our|my)\s+\w+|(?:(?:we|I)\s+)?(?:need|want|would like)\s+(?:an?|the|our)\s+(?!\b(?:chat|call|meeting|coffee|break|rest|update)\b)\w+|(?:dashboard|integration|translation|calculator|newsletter)\s+chahiye)\b/i;

export function extractWithRules(source: string): ExtractedPoint[] {
  const points: ExtractedPoint[] = [];
  for (const match of source.matchAll(clause)) {
    const start = match.index + match[0].length - match[0].trimStart().length;
    const end = match.index + match[0].trimEnd().length;
    if (start >= end) continue;
    const quote = source.slice(start, end);
    if (instruction.test(quote)) continue;

    const firstPoint = points.length;
    for (const rule of rules) {
      const answer = quote.match(rule.answer.pattern);
      if (!answer && !rule.mention.test(quote)) continue;

      const settles: ExtractedPoint["settles"] = [];
      if (answer?.index !== undefined && !uncertain(quote) &&
          !(rule.type === "pages" && openList.test(quote))) {
        const answerStart = start + answer.index;
        settles.push({
          decisionId: rule.answer.id,
          quote: source.slice(answerStart, answerStart + answer[0].length),
        });
      }
      points.push({ type: rule.type, title: rule.title, quote, settles });
    }
    if (points.length === firstPoint && otherRequest.test(quote)) {
      points.push({ type: "other", title: "Other requested work", quote, settles: [] });
    }
  }
  return points;
}
