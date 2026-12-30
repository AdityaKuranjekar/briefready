import { LIMITS } from "../../loop/types";

export type ClientLang = "en" | "hi";

export const CLIENT_LANG_KEY = "briefready.client.lang.v1";

export interface ClientCopy {
  readonly switcherLabel: string;
  readonly intro: string;
  readonly signedOffBy: (name: string, date: string) => string;
  readonly stopped: string;
  readonly understoodHeading: string;
  readonly questionsHeading: string;
  readonly noQuestions: string;
  readonly ownWords: string;
  readonly commentOptional: string;
  readonly sending: string;
  readonly send: string;
  readonly signOffHeading: string;
  readonly signOffMeaning: string;
  readonly agreedHeading: string;
  readonly waiting: string;
  readonly addComment: string;
  /** Said when the questions are not in the chosen language. */
  readonly asWritten: string;
  readonly yourName: string;
  readonly signOffButton: string;
  readonly signOffLater: string;
  readonly checkUpdates: string;
  readonly tryAgain: string;
  readonly loading: string;
  readonly sentThanks: string;
  readonly signedOffThanks: string;
  readonly receipt: { save: string; check: string; unsigned: string };
  readonly incompleteLink: string;
  readonly noPointsYet: string;
  readonly notInMessage: string;
  readonly keptUntil: (date: string, days: number) => string;
  readonly keptFor: (days: number) => string;
  readonly status: {
    readonly confirmed: string;
    readonly unclear: string;
    readonly missing: string;
  };
  readonly problems: {
    readonly 0: string;
    readonly 400: string;
    readonly 403: string;
    readonly 404: string;
    readonly 409: string;
    readonly 410: string;
    readonly 413: string;
    readonly 429: string;
    readonly fallback: string;
  };
}

export const CLIENT_COPY: Record<ClientLang, ClientCopy> = {
  en: {
    switcherLabel: "Language",
    intro: "No account needed. Answer the questions and see what we understood.",
    signedOffBy: (name, date) => `Signed off by ${name} on ${date}. Nothing more is needed.`,
    stopped: "The sender has stopped this. No more answers are needed.",
    understoodHeading: "What we understood",
    questionsHeading: "Questions for you",
    noQuestions: "No questions are waiting for you.",
    ownWords: "Or in your own words",
    commentOptional: "Comment (optional)",
    sending: "Sending",
    send: "Send",
    signOffHeading: "Sign off",
    signOffMeaning: "Signing means you agree with the confirmed points and the agreed answers above. Anything unclear or missing stays open.",
    agreedHeading: "What you agreed",
    waiting: "Nothing to answer right now. The sender will check what you sent.",
    addComment: "Add a comment",
    asWritten: "The questions are in the language the sender used.",
    yourName: "Your name",
    signOffButton: "Sign off",
    signOffLater: "You can sign off here once the open points are settled.",
    checkUpdates: "Check for updates",
    tryAgain: "Try again",
    loading: "Loading.",
    sentThanks: "Sent. Thank you.",
    signedOffThanks: "Signed off. Thank you.",
    receipt: { save: "Download receipt", check: "Check a receipt", unsigned: "This receipt is unsigned." },
    incompleteLink: "This link is not complete. Ask the sender for the full link.",
    noPointsYet: "No points are listed yet.",
    notInMessage: "Not in the message.",
    keptUntil: (date, days) =>
      `We store what is shown here, the answers, the comment and the sign off name. It is kept until ${date}, ${days} days in all, or until the sender deletes it.`,
    keptFor: (days) =>
      `We store what is shown here, the answers, the comment and the sign off name. It is kept for ${days} days, or until the sender deletes it.`,
    status: {
      confirmed: "Confirmed",
      unclear: "Unclear",
      missing: "Missing",
    },
    problems: {
      0: "We could not reach the server. Check your connection and try again.",
      400: "Something in that was not accepted. Check it and try again.",
      403: "This link does not open this project. Ask for the full link again.",
      404: "We could not find this project. Check that the link is complete.",
      409: "This changed while you were looking. Read the new version, then try again.",
      410: "This link has expired or was deleted. Ask the sender for a new one.",
      413: "That is too long. Make it shorter and try again.",
      429: "Too many tries for now. Wait a while and try again.",
      fallback: "Something went wrong on our side. Try again.",
    },
  },
  hi: {
    switcherLabel: "भाषा",
    intro: "अकाउंट बनाने की जरूरत नहीं है। सवालों के जवाब दें और देख लें कि हमने क्या समझा।",
    signedOffBy: (name, date) => `${name} ने ${date} को सहमति दे दी है। अब और कुछ करने की जरूरत नहीं है।`,
    stopped: "भेजने वाले ने इसे रोक दिया है। अब और जवाब देने की जरूरत नहीं है।",
    understoodHeading: "हमने क्या समझा",
    questionsHeading: "आपके लिए सवाल",
    noQuestions: "अभी आपके लिए कोई सवाल बाकी नहीं है।",
    ownWords: "या अपने शब्दों में लिखें",
    commentOptional: "कोई टिप्पणी (वैकल्पिक)",
    sending: "भेजा जा रहा है",
    send: "भेजें",
    signOffHeading: "अंतिम सहमति",
    signOffMeaning: "सहमति देने का मतलब है कि आप ऊपर लिखी पक्की बातों और तय जवाबों से सहमत हैं। जो बातें साफ नहीं हैं या बाकी हैं, वे खुली रहेंगी।",
    agreedHeading: "क्या तय हुआ",
    waiting: "अभी आपको कुछ नहीं करना है। भेजने वाला आपके जवाब देखेगा।",
    addComment: "टिप्पणी लिखें",
    asWritten: "सवाल उसी भाषा में हैं जिसमें भेजने वाले ने लिखे हैं।",
    yourName: "आपका नाम",
    signOffButton: "सहमति दें",
    signOffLater: "बाकी बातें तय हो जाने के बाद आप यहीं से अंतिम सहमति दे सकते हैं।",
    checkUpdates: "नए अपडेट देखें",
    tryAgain: "फिर कोशिश करें",
    loading: "लोड हो रहा है।",
    sentThanks: "भेज दिया गया है। धन्यवाद।",
    signedOffThanks: "आपकी सहमति दर्ज हो गई है। धन्यवाद।",
    receipt: { save: "रसीद डाउनलोड करें", check: "रसीद जाँचें", unsigned: "इस रसीद पर डिजिटल हस्ताक्षर नहीं है।" },
    incompleteLink: "यह लिंक अधूरा है। कृपया भेजने वाले से पूरा लिंक मांगें।",
    noPointsYet: "अभी कोई बात दर्ज नहीं की गई है।",
    notInMessage: "संदेश में नहीं लिखा था।",
    keptUntil: (date, days) =>
      `हम यहां दिखाई गई बातें, आपके जवाब, टिप्पणी और सहमति का नाम सहेजते हैं। यह ${date} तक, कुल ${days} दिन, या भेजने वाले के हटाने तक रखा जाता है।`,
    keptFor: (days) =>
      `हम यहां दिखाई गई बातें, आपके जवाब, टिप्पणी और सहमति का नाम सहेजते हैं। यह ${days} दिन तक, या भेजने वाले के हटाने तक रखा जाता है।`,
    status: {
      confirmed: "तय",
      unclear: "अस्पष्ट",
      missing: "जानकारी बाकी",
    },
    problems: {
      0: "सर्वर से संपर्क नहीं हो पाया। अपना इंटरनेट जांचें और फिर कोशिश करें।",
      400: "इसमें कुछ जानकारी स्वीकार नहीं हुई। जांचें और फिर कोशिश करें।",
      403: "यह लिंक इस प्रोजेक्ट के लिए काम नहीं कर रहा है। कृपया फिर से पूरा लिंक मांगें।",
      404: "यह प्रोजेक्ट नहीं मिला। जांच लें कि लिंक पूरा है या नहीं।",
      409: "जब आप देख रहे थे तब इसमें बदलाव हुआ। नया विवरण पढ़ें और फिर कोशिश करें।",
      410: "यह लिंक समाप्त हो गया है या हटा दिया गया है। भेजने वाले से नया लिंक मांगें।",
      413: "यह बहुत लंबा है। इसे थोड़ा छोटा करें और फिर कोशिश करें।",
      429: "अभी बहुत बार कोशिश हो चुकी है। थोड़ी देर रुककर फिर कोशिश करें।",
      fallback: "हमारी तरफ से कुछ गड़बड़ हो गई। कृपया फिर कोशिश करें।",
    },
  },
};

export function parseClientLang(raw: string | null): ClientLang {
  return raw === "hi" ? "hi" : "en";
}

function defaultStorage(): Storage | undefined {
  try {
    return typeof localStorage === "undefined" ? undefined : localStorage;
  } catch {
    return undefined;
  }
}

export function loadClientLang(storage: Storage | undefined = defaultStorage()): ClientLang {
  try {
    return parseClientLang(storage?.getItem(CLIENT_LANG_KEY) ?? null);
  } catch {
    return "en";
  }
}

export function saveClientLang(lang: ClientLang, storage: Storage | undefined = defaultStorage()): ClientLang {
  try {
    storage?.setItem(CLIENT_LANG_KEY, lang);
  } catch {
    // Private windows or full storage still work for this visit.
  }
  return lang;
}

export function formatClientDay(at: number, lang: ClientLang = "en"): string {
  const locale = lang === "hi" ? "hi-IN" : "en-GB";
  return new Date(at).toLocaleDateString(locale, { day: "numeric", month: "long", year: "numeric" });
}

export function clientKeptText(lang: ClientLang = "en", until?: number): string {
  const copy = CLIENT_COPY[lang];
  return until ? copy.keptUntil(formatClientDay(until, lang), LIMITS.days) : copy.keptFor(LIMITS.days);
}

const KNOWN_STATUSES = [0, 400, 403, 404, 409, 410, 413, 429] as const;
type KnownStatus = (typeof KNOWN_STATUSES)[number];

function isKnownStatus(status: number): status is KnownStatus {
  return (KNOWN_STATUSES as readonly number[]).includes(status);
}

export function clientProblemText(status: number, lang: ClientLang = "en"): string {
  const problems = CLIENT_COPY[lang].problems;
  return isKnownStatus(status) ? problems[status] : problems.fallback;
}
