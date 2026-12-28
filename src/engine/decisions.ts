import type { Decision, ItemType } from "./types";

/** The written test for "clear": an item is clear only when every decision listed for its type is settled.
 *  This table is our own judgement. It will be checked against our survey of freelancers. */
export const DECISIONS: Decision[] = [
  { id: "pages.list", type: "pages", question: "Which pages do you need?", ask: "Which pages do you need? For example home, about and contact.", why: "The number of pages sets most of the work.", options: ["One page", "Home, about, contact"], rework: 3 },
  { id: "ordering.how", type: "ordering", question: "How should customers order?", ask: "How should your customers order: a message on WhatsApp, an order form, or a cart with online payment?", why: "A WhatsApp button and a full cart are very different jobs.", options: ["Message on WhatsApp", "Order form", "Cart with online payment"], rework: 3 },
  { id: "payments.how", type: "payments", question: "How should people pay?", ask: "Should people pay online, or on delivery?", why: "Online payment needs an account and extra testing.", options: ["Pay online", "Pay on delivery"], rework: 3 },
  { id: "booking.how", type: "booking", question: "Should a booking be confirmed at once, or by you?", ask: "When someone books, should it be confirmed at once, or do you want to confirm each one?", why: "Instant booking needs a live calendar.", options: ["Confirmed at once", "I confirm each one"], rework: 3 },
  { id: "form.fields", type: "form", question: "What should the form ask for, and where should it go?", ask: "What should the form ask for, and who should receive it?", why: "It decides what we build and who gets the message.", options: ["Name, phone and message, by email"], rework: 1 },
  { id: "social.count", type: "social", question: "How many posts, and for which platforms?", ask: "How many posts do you need, and for which platforms?", why: "The count sets the work.", options: [], rework: 3 },
  { id: "social.captions", type: "social", question: "Who will write the captions?", ask: "Will you write the captions, or should I write them?", why: "Writing captions adds work to every post.", options: [], rework: 2 },
  { id: "video.footage", type: "video", question: "Who will supply the footage?", ask: "Will you send the footage, or should I film it?", why: "Filming changes the time, equipment and cost.", options: [], rework: 2 },
  { id: "video.channel", type: "video", question: "Where will the video be shown?", ask: "Where will the video be shown?", why: "The channel determines the framing and versions to deliver.", options: [], rework: 2 },
  { id: "content.who", type: "content", question: "Who will give the text and photos?", ask: "Will you send the text and photos, or should I make them?", why: "Writing and photography are separate work.", options: ["I will send them", "Please make them"], rework: 2 },
  { id: "style.reference", type: "style", question: "Which website do you like the look of?", ask: "Is there a website whose look you like? A link is enough.", why: "Style words mean different things to different people.", options: [], rework: 2 },
  { id: "logo.exists", type: "logo", question: "Do you already have a logo?", ask: "Do you already have a logo, or should I design one?", why: "Designing one is separate work.", options: ["Yes, I will send it", "No, please design one"], rework: 2 },
  { id: "logo.use", type: "logo", question: "Where will the logo be used?", ask: "Where will you use the logo: only on screens, or in print and on a signboard too?", why: "A signboard or print needs different files than a phone screen.", options: ["Phone and web only", "Print or signboard too"], rework: 3 },
  { id: "logo.deliverables", type: "logo", question: "Which files or items do you need?", ask: "Which files or items do you need, such as PNGs, a vector file, or print-ready artwork?", why: "The handover determines which artwork and exports to prepare.", options: [], rework: 2 },
  { id: "logo.reference", type: "logo", question: "Which logos or brands do you like?", ask: "Are there any logos or brands you like? A name or a link is enough.", why: "References help agree on a direction before drawing concepts.", options: [], rework: 2 },
  { id: "deadline.date", type: "deadline", question: "What date do you need it by?", ask: "What date do you need it by?", why: "A date tells us what fits.", options: [], rework: 2 },
  { id: "budget.range", type: "budget", question: "What budget range do you have in mind?", ask: "What budget do you have in mind?", why: "It helps us suggest what fits.", options: [], rework: 2 },
  { id: "approval.who", type: "approval", question: "Who gives the final yes?", ask: "Will anyone else need to okay the final work, or just you?", why: "So we both know when it is finished.", options: ["I do", "I decide with others"], rework: 2 },
  { id: "hosting.who", type: "hosting", question: "Do you already have a domain and hosting?", ask: "Do you already have a domain and hosting?", why: "Someone has to set it up and pay for it.", options: ["Yes, both", "Only a domain", "Neither"], rework: 1 },
  { id: "upkeep.who", type: "upkeep", question: "Who keeps the site up to date after launch, and what does it cost each month?", ask: "After launch, who keeps the website up to date: you, or me for a monthly fee?", why: "Updates after launch are ongoing work with a monthly cost.", options: ["I will update it", "You look after it for a monthly fee"], rework: 1 },
  { id: "app.platform", type: "app", question: "Where should the app run?", ask: "Should the app run on Android, iPhone, or both?", why: "Each platform adds work.", options: ["Android", "iPhone", "Both", "Web only"], rework: 3 },
  { id: "app.features", type: "app", question: "What should people be able to do in the app?", ask: "What should people be able to do in the app?", why: "The list of actions sets most of the work.", options: [], rework: 3 },
  { id: "video.length", type: "video", question: "How many videos, and how long is each?", ask: "How many videos do you need, and how long is each?", why: "Length and count set the editing time.", options: [], rework: 3 },
  { id: "writing.topics", type: "writing", question: "What topics should the writing cover?", ask: "What topics should I cover?", why: "The topics determine the research.", options: [], rework: 3 },
  { id: "writing.length", type: "writing", question: "How many pieces, and how long is each?", ask: "How many pieces do you need, and how long should each be?", why: "The number and length set the writing time.", options: [], rework: 3 },
  { id: "writing.reviewer", type: "writing", question: "Who will check the facts?", ask: "Who will check the facts before publication?", why: "A named reviewer can catch errors before publication.", options: [], rework: 3 },
  { id: "photo.count", type: "photo", question: "How many products or subjects need photos?", ask: "How many products or subjects should I photograph?", why: "The number of subjects sets the shooting and editing time.", options: [], rework: 3 },
  { id: "photo.location", type: "photo", question: "Where should the shoot happen?", ask: "Where should the shoot happen?", why: "Location affects travel, lighting and equipment.", options: [], rework: 3 },
  { id: "photo.use", type: "photo", question: "How will you use the photos?", ask: "How will you use the photos?", why: "Usage affects the shots and the files needed.", options: [], rework: 3 },
  { id: "document.count", type: "document", question: "How many slides or pages do you need?", ask: "How many slides or pages do you need?", why: "The length sets the layout work.", options: [], rework: 3 },
  { id: "document.content", type: "document", question: "Who will supply the content?", ask: "Will you supply the content, or should I draft it?", why: "Drafting the content adds work.", options: [], rework: 3 },
  { id: "document.use", type: "document", question: "How will the document be used?", ask: "How will you use it? For example, will you present it live, email it, or print it?", why: "The use determines the layout and delivery format.", options: [], rework: 3 },
  { id: "translation.scope", type: "translation", question: "Which pages or files need translating?", ask: "Which pages, sections or files would you like translated?", why: "The source material determines the amount of translation.", options: [], rework: 3 },
  { id: "translation.languages", type: "translation", question: "Which languages do you need?", ask: "Which languages should I translate it into?", why: "Each target language is a separate translation.", options: [], rework: 3 },
  { id: "translation.reviewer", type: "translation", question: "Who will check the translation?", ask: "Who will check the translation before it goes live or gets shared?", why: "A reviewer can verify terminology and tone.", options: [], rework: 3 },
  { id: "other.done", type: "other", question: "What would the finished work look like?", ask: "What should this look like when it is finished?", why: "It tells us when this part is done.", options: [], rework: 2 },
];
export const decisionsFor = (type: ItemType) => DECISIONS.filter((d) => d.type === type);
/** Common decisions. The brief adds the content placeholder only where client assets may be needed. */
export const ALWAYS_NEEDED: ItemType[] = ["content", "deadline", "approval"];

const count = String.raw`(?:[1-9]\d*|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|ek|do|teen|chaar|paanch|cheh|dus)`;
const destinations = String.raw`(?:Instagram|Insta|YouTube|Facebook|LinkedIn|TikTok|TV|a cinema|(?:our |the |my )?web\s?site|(?:our |the |my )?app|(?:the |our )?(?:event|launch|opening)|(?:the |our )?online shop|a catalogue|catalogue|catalog|(?:product |landing )?pages?|print|packaging|ads?)`;
const sender = String.raw`(?:(?:I|we|you)(?:['’]ll| will| must)\s+(?:send|supply|provide|share|film|shoot|write|draft)|(?:please|can you)\s+(?:film|shoot|write|draft))`;
export const designFile = String.raw`(?:SVGs?|PNGs?|JPEGs?|JPGs?|PDFs?|EPS|AI files?|vector files?|print[- ]ready (?:files?|artwork))`;

const videos = String.raw`(?:videos?|reels?|films?)`;
const writing = String.raw`(?:blog articles?|articles?|articals?|blog posts?|posts?|pieces?|scripts?|press releases?)`;
const platforms = String.raw`(?:Instagram|Insta|Facebook|LinkedIn|TikTok|YouTube|Threads|Pinterest)`;
export const platformAnswer = new RegExp(String.raw`^(?:on\s+)?${platforms}(?:\s*(?:,|and|aur|&)\s*${platforms})*$`, "iu");
const post = String.raw`(?:(?:${platforms}|social media)\s+)?posts?`;
const duration = String.raw`[1-9]\d*\s*[- ]?\s*(?:seconds?|minutes?|secs?|mins?)`;
const words = String.raw`[1-9]\d*\s*[- ]?\s*words?`;
const quantity = String.raw`(?<![\d.,/-])\b(?:(?:about|around|roughly|approx(?:imately)?|kareeb|lagbhag|takriban)\s+)?(?<!\d\s*(?:-|–|—|to|or|ya|se|/)\s*)${count}`;
const units = (unit: string) => new RegExp(String.raw`${quantity}\s*(?:[- ](?:short|long|new))?\s+${unit}\b`, "iu");
export const recurrence = /\b(?:(?:per|a|every|each)\s+(day|week|month)|(?:daily|weekly|monthly)(?:\s+basis)?|har\s+(?:din|hafte|mahine))\b/iu;
const runLength = new RegExp(String.raw`\b(?:for|over)\s+${quantity}\s+(?:days?|weeks?|months?)\b`, "iu");
const language = String.raw`(?:English|Hindi|Urdu|Bengali|Bangla|Marathi|Gujarati|Punjabi|Tamil|Telugu|Kannada|Malayalam|Odia|Assamese|Sanskrit|Nepali|Sinhala|Arabic|Persian|French|German|Spanish|Portuguese|Italian|Russian|Ukrainian|Dutch|Chinese|Mandarin|Cantonese|Japanese|Korean|Thai|Vietnamese|Indonesian|Malay|Turkish|Greek|Hebrew|Polish|Swedish|Danish|Norwegian|Finnish|Swahili)`;
const languageList = String.raw`${language}(?:\s*(?:,|and|aur|&)\s*${language})*`;
export const languageAnswer = new RegExp(String.raw`^${languageList}$`, "iu");

/** Store independently supported parts so the same decision can ask just for what is open. */
export const DECISION_PARTS = {
  "video.length": {
    count: new RegExp(String.raw`\b(?:an?\s+${videos}|${quantity}\s+(?:(?:${duration}|short|long)\s+)?${videos})\b`, "iu"),
    length: new RegExp(String.raw`\b(?:${duration}[- ]+${videos}|${videos}\s*,?\s*(?:(?:of|each|at)\s+)?${duration}|${duration}\s+(?:each|per (?:video|reel|film)))\b`, "iu"),
  },
  "writing.length": {
    count: new RegExp(String.raw`\b(?:${quantity}\s+(?:(?:${words}|short|long)\s+)?${writing}|an?\s+${writing})\b`, "iu"),
    length: new RegExp(String.raw`\b(?:${words}[- ]+${writing}|${writing}\s*,?\s*(?:(?:of|each|at)\s+)?${words}|${words}\s+(?:each|per (?:article|piece|post|script)))\b`, "iu"),
  },
  "social.count": {
    count: units(post),
    platforms: new RegExp(String.raw`\b(?:${platforms}\s+(?:(?:pe|par|ke liye|on)\s+)?(?:${count}\s+)?posts?|posts?\s+(?:for|on|to)\s+${platforms})\b`, "iu"),
    run: runLength,
  },
} satisfies Record<string, Record<string, RegExp>>;

/** An amount each month. "Monthly" alone names no cost. */
const monthly = String.raw`(?:₹|\$|rs\.?|inr)\s*\d[\d,]*\s*(?:k\s*)?(?:a|per|every|each|\/)\s*month`;
const site = String.raw`(?:it|(?:the|our|my) (?:web\s?)?site)`;

/** Exact phrases that state the new decisions. Also used to find evidence in the rules path. */
export const SCOPE_ANSWERS: Record<string, RegExp> = {
  "logo.deliverables": new RegExp(String.raw`\b(?:deliver|export|need|want|send (?:us|me)|(?:logos?|artwork|design) (?:in|as)|(?:file formats?|deliverables)\s*[:=])\s*(?:the (?:logo |design )?(?:files? )?(?:as |in )?)?${designFile}(?:(?:\s*[,/]|\s+(?:and|aur))\s*${designFile})*\b`, "iu"),
  "logo.reference": /\b(?:[Ll]ogos?\s+like|[Bb]rands?\s+(?:like|we like)|(?:[Ww]e|I)\s+like|[Ii]nspired by|(?:[Ll]ogo|[Dd]esign|[Bb]rand) reference(?:\s+is|:))\s+(?:https?:\/\/\S+|www\.\S+|[A-Z][\p{L}\d&.-]+)(?:\s+(?:and|aur)\s+[A-Z][\p{L}\d&.-]+)?/u,
  "video.footage": new RegExp(String.raw`\bwe\s+(?:shoot|film|record)\b|\b${sender}\s+(?:(?:you|us|the|our|raw|all|new|source|original)\s+){0,4}(?:footage|clips?|video)\b|\b(?:(?:footage|clips?)\s+(?:hum|main|aap)\s+|(?:hum|main|aap)\s+(?:raw\s+)?(?:footage|clips?)\s+)(?:de\s*denge|denge|dunga|dungi|doge|bhej\w*(?:\s+(?:denge|dunga|dungi|doge))?|shoot kar\w*)\b`, "iu"),
  "video.channel": new RegExp(String.raw`\b(?:(?:show|play|screen|post|publish|upload|run)(?:n|ed)?(?: it| them)?\s+(?:on|at|in)|(?:videos?|reels?|films?)\s+(?:for|on)|(?:where it will run|placement|platform)\s*(?:is|:))\s+${destinations}\b(?!\s+(?:launch|opening|release|redesign)\b)|\b${destinations}\s+pe\s+(?:dikhayenge|chalayenge|post kar\w*)\b`, "iu"),
  "social.captions": new RegExp(String.raw`\b${sender}\s+(?:(?:you|us|the|all|our)\s+){0,3}captions?\b|\bcaptions?\s+(?:hum|main|aap)\s+(?:hi\s+)?(?:likh\w*|denge|dunga|dungi|doge|bhej\w*)\b`, "iu"),
  "writing.topics": /\b(?:topics?\s*(?:are|is|:)|(?:articles?|blog posts?)\s+(?:on|about)|write\s+about)\s+[\p{L}\d][\p{L}\p{N} '’,-]*/iu,
  "writing.reviewer": /\b(?:(?:Dr\.?\s+[\p{L}]+|(?:my|our|the)\s+(?:doctor|editor|medical team|manager|dietitian|vet)|I|we)\s+(?:will|can)\s+(?:fact[- ]check(?: it| them)?|(?:check|review|verify)\s+(?:the\s+)?facts)|facts?\s+(?:hum|main|aap)\s+(?:check|verify)\s+kar\w*)\b/iu,
  "photo.count": new RegExp(String.raw`(?<=\bphotos? of )${count}\s+\w+s\b|\b${count}\s+(?:different\s+)?(?:products?|items?|dishes|rooms?|SKUs?|people|models?|subjects?|log|cheezein)\b`, "iu"),
  "photo.location": /\b(?:shoot(?:ing)?\s+(?:is\s+)?(?:at|in)|location\s*(?:is|:))\s+(?:(?:our|my|your|the|a)\s+(?:studio|shop|store|factory|warehouse|office|clinic|gym|home)|[A-Z][\p{L}-]+)\b|\b(?:studio|shop|office|ghar|dukaan)\s+(?:pe|par|mein)\s+(?:shoot|photos?)\b/iu,
  "photo.use": new RegExp(String.raw`\b(?:(?:photos?|pictures?|images?)\s+(?:are\s+)?(?:for|will go on)|(?:use|put)\s+(?:them|the photos)\s+(?:on|in|for)|usage\s*(?:is|:))\s+${destinations}\b(?!\s+(?:launch|opening|release|redesign)\b)`, "iu"),
  "document.count": new RegExp(String.raw`${quantity}[- ]+(?:slides?|pages?)\b`, "iu"),
  "document.content": new RegExp(String.raw`\b(?:content|text|copy)\s+(?:is|are)\s+(?:already\s+)?(?:final|ready)\b|\b${sender}\s+(?:(?:you|us|all|the|our|draft|source|slide)\s+){0,4}(?:content|text|copy|notes|material)\b|\b(?:content|text|copy|notes)\s+(?:hum|main|aap)\s+(?:denge|dunga|dungi|doge|bhej\w*|likh\w*)\b`, "iu"),
  "document.use": /\b(?:present (?:it|them) (?:live|at the meeting)|(?:we'll|we will) (?:print|email) (?:it|them)|for (?:live presentation|printing|email distribution|internal use)|(?:usage|audience)\s*(?:is|:)\s*(?:board meeting|classroom|internal training|investors))\b/iu,
  "translation.scope": /\b(?:translat\w*\s+(?:(?:all|every)\s+(?:the\s+|our\s+)?(?:pages?|files?|slides?|chapters?)|(?:the\s+)?(?:homepage|home page|contact page|about page))|(?:the\s+)?(?:entire|whole)\s+(?:website|site|document|manual|file|book|deck))\b/iu,
  "translation.languages": new RegExp(String.raw`\b(?:into|to|target languages?\s*[:=])\s*${languageList}\b|\b${languageList}\s+(?:mein|me|mai)\b`, "iu"),
  "translation.reviewer": /\b(?:(?:we|I|(?:our|my|the)\s+(?:editor|reviewer|translator|manager|language team))\s+will\s+(?:review|check|proofread|approve)\s+(?:the\s+)?(?:translation|translated (?:text|files?|pages?))|(?:translation|anuvaad)\s+(?:hum|main|aap)\s+(?:check|review)\s+kar\w*)\b/iu,
  "app.platform": /\b(?:Android|iOS|iPhone)\s+(?:pe|par|ke liye)\b/iu,
  // They do it themselves, or they name what they pay for it each month. "Maintenance" alone says neither.
  "upkeep.who": new RegExp(String.raw`\b(?:we|I)(?:['’]ll| will)\s+(?:update|maintain|manage|look after)\s+${site}(?:\s+(?:ourselves|myself))?\b|\b(?:maintain|maintenance|look after|updates?|upkeep)\b[^.!?\n]{0,40}?${monthly}\b`, "iu"),
};

/** What an answer to each decision must contain. A quote that does not fit is ignored, so a model cannot settle
 *  "How should customers order?" with an unrelated phrase. "other" and "app.features" have no pattern on purpose:
 *  a quote cannot prove that list is complete, so a person must settle it. */
export const ANSWERS: Record<string, RegExp> = {
  ...SCOPE_ANSWERS,
  "pages.list": /\bpages?\b|\bone[- ]pager\b|\b(?:home|about|contact|menu|gallery|landing|services)\b/iu,
  "ordering.how": /\b(?:whats\s?app|form|cart|checkout|phone|call|dm|instagram)\b/iu,
  "payments.how": /\b(?:upi|cards?|razorpay|stripe|paypal|cash|cod|delivery|online|gateway|g\s?pay|paytm|bank)\b/iu,
  "booking.how": /\b(?:confirm\w*|instant\w*|calendar|manual\w*|call|whats\s?app|approve\w*|calendly|auto(?:matic\w*)?)\b/iu,
  "form.fields": /\b(?:name|e-?mail|phone|message|address|fields?)\b/iu,
  "content.who": /\b(?:send|provide|give|write|supply|share|ready|have|denge|dunga|dungi|bhej\w*|create|shoot|likh\w*)\b/iu,
  "style.reference": /https?:|www\.|\.(?:com|in|co|org|net)\b|\b[Ll]ike\s+[A-Z]/u,
  "logo.exists": /\blogo\b/iu,
  "logo.use": /\b(?:web(?:site)?|online|app|instagram|insta|social|print\w*|sign\s?boards?|banner|cards?|packag\w*|menu|t-?shirts?|svg|png|pdf|ai\s+file)\b/iu,
  "deadline.date": /\b(?:\d{1,2}(?:st|nd|rd|th)?[\s-]+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{1,2})\b|\d{1,2}\s*[/.-]\s*\d|\b\d+\s*(?:days?|weeks?|months?|din|hafte|mahine)\b/iu,
  "budget.range": /\d/u,
  "approval.who": /\b(?:approv\w*|final\w*|sign\s?-?off|decid\w*|confirm\w*)\b/iu,
  "hosting.who": /\b(?:domain|hosting|server)\b/iu,
  "app.platform": /\b(?:android|ios|iphone|ipad|web|browser[- ]only|play\s?store|app\s?store)\b/iu,
};
/** One item each per project: a passing mention ("a website") joins the detailed one ("home and menu page"). */
export const ONE_ITEM: ItemType[] = ["pages", "ordering", "payments", "booking", "content", "style", "logo", "approval", "hosting", "app"];
/** A project can have several of these, each a separate job, so one answer settles one of them. */
export const PER_ITEM: ItemType[] = ["form", "video", "social", "writing", "photo", "document", "translation", "other"];
/** A project has one of these, so two different ones are a contradiction to ask about. */
export const SINGLE_VALUE: ItemType[] = ["deadline", "budget"];
