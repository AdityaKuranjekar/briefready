/** What a freelancer can pick for each question. A pick is their own guess, never the client's answer,
 *  so `value` is written to read well after "My suggestion:" in the reply. A label stays short enough
 *  to sit on one line of a pill on a small phone. */
export interface Choice { label: string; value: string }
export interface ChoiceSet { options: Choice[]; date: boolean }

/** The taste words are sentences written for the reply. These are too long for a pill. */
const SHORT: Record<string, string> = {
  "classic with fine serif letters": "classic serif letters",
  "rich with deep colours and gold": "deep colours and gold",
  "rich colours with soft music": "rich colour, soft music",
  "soft cards and rounded corners": "soft rounded cards",
  "a small icon beside the name": "small icon and name",
  "lots of space, no extra lines": "lots of space",
  "a strict grid with clear boxes": "a strict grid",
  "one column, one action per screen": "one simple column",
  "one plain symbol with the name": "plain symbol and name",
  "one colour that prints anywhere": "one printable colour",
  "one page with the essentials": "one essential page",
  "a few pages with plain menus": "a few plain pages",
  "large buttons and very little text": "big buttons, little text",
};
const capital = (words: string) => words[0]!.toUpperCase() + words.slice(1);
const same = (...values: string[]): Choice[] => values.map((value) => ({ label: capital(SHORT[value] ?? value), value }));
const pairs = (...list: [string, string][]): Choice[] => list.map(([label, value]) => ({ label, value }));

export const CHOICES: Record<string, Choice[]> = {
  "pages.list": same("one page", "home, about and contact", "five or more pages"),
  "ordering.how": same("a message on WhatsApp", "an order form", "a cart with online payment"),
  "payments.how": pairs(["Online payment", "online payment"], ["Payment on delivery", "payment on delivery"], ["Online and on delivery", "both online and on delivery"]),
  "booking.how": pairs(["Confirmed at once", "bookings are confirmed at once"], ["They confirm each one", "you confirm each booking"]),
  "form.fields": pairs(["Name, phone and message", "name, phone and message, sent to you by email"], ["A few more details", "a few more details than name and phone"]),
  "social.count": pairs(["8 a month, one platform", "eight posts a month on one platform"], ["12 a month, two platforms", "twelve posts a month on two platforms"], ["Daily posts", "daily posts"]),
  "social.captions": pairs(["They write them", "you write the captions"], ["I write them", "I write the captions"]),
  "video.footage": pairs(["They send the footage", "you send the footage"], ["I film it", "I film it"]),
  "video.channel": same("Instagram or WhatsApp", "YouTube", "a screen at your place"),
  "video.length": same("about 30 seconds", "about a minute", "two to three minutes"),
  "content.who": pairs(["They send text and photos", "you send the text and photos"], ["I arrange them", "I arrange the text and photos"], ["Some from each", "we each supply part of the text and photos"]),
  "style.reference": same("simple with lots of space", "bright and bold", "classic and formal"),
  "logo.exists": pairs(["They have a logo", "you send your current logo"], ["They need a new one", "I design a new logo"]),
  "logo.use": pairs(["Phones and web only", "it is used on phones and the web only"], ["Print or signboard too", "it is used in print or on a signboard too"]),
  "logo.deliverables": same("PNG and SVG files", "print-ready files as well"),
  "approval.who": pairs(["They decide alone", "you give the final approval yourself"], ["A partner or team too", "someone else also approves it"]),
  "hosting.who": pairs(["They already have it", "you already have the domain and hosting"], ["I set it up", "I set up the domain and hosting"]),
  "app.platform": same("Android only", "iPhone only", "both Android and iPhone"),
  "writing.length": same("about 500 words each", "about 1,000 words each", "longer pieces"),
  "writing.reviewer": pairs(["They check the facts", "you check the facts"], ["I check them", "I check the facts"]),
  "photo.count": same("up to 10 items", "about 25 items", "50 or more items"),
  "photo.location": same("at your place", "at my studio", "somewhere outdoors"),
  "photo.use": pairs(["Website and social", "the website and social media"], ["Print", "print"], ["Online and print", "both online and print"]),
  "document.count": pairs(["Up to 10 pages or slides", "up to 10 pages or slides"], ["About 20 pages or slides", "about 20 pages or slides"], ["Over 30 pages or slides", "more than 30 pages or slides"]),
  "document.content": pairs(["They send the content", "you send the content"], ["I write it", "I write the content"]),
  "document.use": same("presenting on a screen", "printing", "sending by email"),
};

/** The table in the engine asks the client. These ask the freelancer, about the client. */
const TITLES: Record<string, string> = {
  "pages.list": "Which pages do they need?",
  "booking.how": "How should a booking be confirmed?",
  "social.count": "How many posts do they need?",
  "video.length": "How long should each video be?",
  "content.who": "Who will supply the text and photos?",
  "style.reference": "How should it look?",
  "logo.exists": "Do they already have a logo?",
  "logo.deliverables": "Which files do they need?",
  "logo.reference": "Which logos or brands do they like?",
  "deadline.date": "When do they need it?",
  "budget.range": "What is their budget?",
  "hosting.who": "Do they already have a domain and hosting?",
  "writing.length": "How long should each piece be?",
  "photo.count": "How many items need photos?",
  "photo.use": "How will they use the photos?",
  "document.count": "How many slides or pages do they need?",
  "translation.languages": "Which languages do they need?",
};

/** The question as the freelancer reads it. A question the AI wrote stays as it is. */
export function titleFor(id: string, question: string, taste?: readonly string[]): string {
  return taste?.length ? "Which of these is closest?" : TITLES[id] ?? question;
}

const DATES = pairs(["This week", "ready this week"], ["This month", "ready this month"]);

/** `taste` holds the choices for the client's own word, such as "modern". They come before the table. */
export function choicesFor(id: string, taste?: readonly string[]): ChoiceSet {
  if (id === "deadline.date") return { options: DATES, date: true };
  return { options: taste?.length ? same(...taste) : CHOICES[id] ?? [], date: false };
}
