import { buildBrief } from "../engine/buildBrief";
import { extractWithRules } from "../extract/rules";
import { replyText } from "../reply";

const PRICE = " How much would this cost?";

/** One open phrase of the client's message: what the freelancer is asked, three fair ways to read those exact words,
 *  and what to ask the client when they are not sure which it is. */
const phrase = <T extends string>(text: T, ask: string, readings: readonly [string, string, string], client: string) =>
  ({ text, ask, readings, client });

/** Invented client messages for the home page. The questions and reply in the last section are never written here: the engine makes them. */
export const trades = {
  Logo: {
    message: "Hi! We need a logo for our new gym. Something bold, and we need it ASAP." + PRICE,
    words: [
      phrase("a logo", "They wrote “a logo”. What should you design?", ["Only the gym’s name", "A new symbol", "The name and a symbol"],
        "When you say a logo, do you mean the gym’s name, a symbol, or both?"),
      phrase("our new gym", "They wrote “our new gym”. Where will the logo go?", ["On their phone screen", "On the signboard", "On T-shirts too"],
        "Where will you use it first: online, on the signboard or on T-shirts?"),
      phrase("ASAP", "They wrote “ASAP”. When do they need it?", ["This week", "This month", "Before the gym opens"],
        "Which date do you need it by?"),
    ],
    unsaid: ["where the logo will be used", "which files they need", "what they can spend"],
  },
  Reels: {
    message: "Hi! We need 3 reels for our café’s launch. Something catchy, and we need them ASAP." + PRICE,
    words: [
      phrase("3 reels", "They wrote “3 reels”. What work will you do?", ["Editing clips they send", "One shoot, then editing", "Script, filming and editing"],
        "Will you send me clips for the reels, or should I film them?"),
      phrase("catchy", "They wrote “catchy”. What would make the reels catchy?", ["A popular song", "A funny moment", "The offer in big text"],
        "Can you send me one reel that feels catchy to you?"),
      phrase("ASAP", "They wrote “ASAP”. When do they need the reels?", ["This week", "This month", "Before the café launches"],
        "Which date do you need the reels by?"),
    ],
    unsaid: ["how long each reel is", "who films it", "what they can spend"],
  },
  "Product photos": {
    message: "Hi! We need product photos for our candle shop. Something premium, and we need them ASAP." + PRICE,
    words: [
      phrase("product photos", "They wrote “product photos”. What kind of photos should you take?", ["Plain white backgrounds", "Styled scenes with props", "People using the candles"],
        "Do you want plain backgrounds, styled scenes, or people using the candles?"),
      phrase("premium", "They wrote “premium”. What would look premium to them?", ["Dark, with soft light", "Bright, with lots of space", "Rich props like wood"],
        "Can you send me a photo that looks premium to you?"),
      phrase("ASAP", "They wrote “ASAP”. When do they need the photos?", ["This week", "This month", "Before their next sale"],
        "Which date do you need the photos by?"),
    ],
    unsaid: ["how many products", "where to shoot", "what they can spend"],
  },
  App: {
    message: "Hi! We need an app for our tuition classes. Something simple, and we need it ASAP." + PRICE,
    words: [
      phrase("an app", "They wrote “an app”. What should you build?", ["A notice board", "Homework and attendance", "Fee payments as well"],
        "What should parents be able to do in the app?"),
      phrase("simple", "They wrote “simple”. How should the app be simple?", ["Very few screens", "Big, clear buttons", "A plain design"],
        "Which app do you find simple to use?"),
      phrase("ASAP", "They wrote “ASAP”. When do they need the app?", ["This week", "This month", "Before next term"],
        "Which date do you need the app by?"),
    ],
    unsaid: ["which phones it must run on", "who sends the text and photos", "what they can spend"],
  },
  Articles: {
    message: "Hi! We need some articles for our travel website. Something simple, and we need them ASAP." + PRICE,
    words: [
      phrase("some articles", "They wrote “some articles”. How many should you write?", ["About three", "About ten", "One every week"],
        "How many articles do you have in mind?"),
      phrase("simple", "They wrote “simple”. How should the articles be simple?", ["Easy, everyday words", "Short pieces", "A page with few pictures"],
        "Can you share an article that feels simple to you?"),
      phrase("ASAP", "They wrote “ASAP”. When do they need the first article?", ["This week", "This month", "Before the holidays"],
        "Which date do you need the first article by?"),
    ],
    unsaid: ["the topics", "how long each one is", "what they can spend"],
  },
} as const;

export type Trade = keyof typeof trades;

/** What the engine really says about an example: its questions, the phrase each grew from, and the reply. */
export function readTrade(name: Trade) {
  const { message, words } = trades[name];
  const brief = buildBrief(message, extractWithRules(message));
  return {
    questions: brief.questions.map(({ ask, itemIds }) => {
      const quotes = brief.items.filter(({ id }) => itemIds.includes(id)).flatMap(({ evidence }) => evidence);
      const found = words.find(({ text }) => {
        const start = message.indexOf(text);
        return quotes.some((quote) => quote.start < start + text.length && start < quote.end);
      });
      return { ask, word: (found ?? words[0]).text };
    }),
    reply: replyText(brief),
  };
}
