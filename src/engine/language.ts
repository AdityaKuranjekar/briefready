/** Hinglish typed in Latin letters gets a Hinglish reply. Devanagari gets the English frame. */
const markers = /\b(?:chah(?:i)?ye|chaiye|hai|hain|karna|karni|karo|banana|banwana|bana|mujhe|humein|hamein|hume|humko|apna|apni|apne|hum|mera|meri|mere|hamara|hamari|hamare|humara|humari|humare|ke liye|denge|dunga|dungi|bhejenge|tak|aur|wala|mein|nahi|aap|kab|lena|bhi)\b/giu;

export function isHinglish(text: string): boolean {
  const found = new Set((text.match(markers) ?? []).map((word) => word.toLowerCase()));
  return found.size > 1 || found.has("chahiye") || found.has("chaiye");
}

/** A model's question must be in the client's style too. */
export const soundsHinglish = (question: string) => /\b(?:aap\w*|kya|hai|hain|chahiye|kaun\w*|kahan|kitn\w*|kab|liye|hoga|hogi|honge|karenge|kaise|kis)\b/iu.test(question);

/** Written by hand, one for each decision. Nothing here is translated at run time. */
export const hinglishQuestions: Record<string, string> = {
  "pages.list": "Kaun se pages chahiye? Jaise home, about aur contact.",
  "ordering.how": "Customers order kaise karenge: WhatsApp message, order form, ya online payment wala cart?",
  "payments.how": "Payment online leni hai ya delivery par?",
  "booking.how": "Booking turant confirm ho, ya aap khud confirm karenge?",
  "form.fields": "Form mein kya-kya poochna hai, aur woh kisko milega?",
  "social.count": "Kitne posts chahiye, aur kis platform ke liye?",
  "social.captions": "Captions aap likhenge, ya main likhoon?",
  "video.footage": "Footage aap bhejenge, ya shoot bhi karna hai?",
  "video.channel": "Video kahan dikhana hai: Instagram, YouTube, ya kahin aur?",
  "video.length": "Kitne videos chahiye, aur har ek kitna lamba?",
  "content.who": "Text aur photos aap bhejenge, ya main banaoon?",
  "style.reference": "Koi design hai jiska look aapko pasand hai? Link ya naam kaafi hai.",
  "logo.exists": "Aapke paas logo pehle se hai, ya naya design karna hai?",
  "logo.use": "Yeh kahan use hoga: sirf online, ya print aur board par bhi?",
  "logo.deliverables": "Kaun si files chahiye: PNG, vector, ya print wali?",
  "logo.reference": "Koi logo ya brand jo aapko pasand ho? Naam ya link kaafi hai.",
  "deadline.date": "Kis date tak chahiye?",
  "budget.range": "Budget kitna socha hai?",
  "approval.who": "Final haan aap denge, ya koi aur bhi dekhega?",
  "hosting.who": "Domain aur hosting pehle se hai?",
  "upkeep.who": "Launch ke baad website kaun update karega: aap, ya main monthly fee par?",
  "app.platform": "App Android par chahiye, iPhone par, ya dono?",
  "app.features": "App mein log kya-kya kar sakein?",
  "writing.topics": "Kin topics par likhna hai?",
  "writing.length": "Kitne pieces chahiye, aur har ek kitna lamba?",
  "writing.reviewer": "Facts publish hone se pehle kaun check karega?",
  "photo.count": "Kitne products ya cheezon ki photos leni hain?",
  "photo.location": "Shoot kahan karna hai?",
  "photo.use": "Photos kahan use hongi?",
  "document.count": "Kitni slides ya pages chahiye?",
  "document.content": "Content aap denge, ya main draft karoon?",
  "document.use": "Yeh kaise use hoga: live present, email, ya print?",
  "translation.scope": "Kaun se pages ya files translate karne hain?",
  "translation.languages": "Kis language mein translate karna hai?",
  "translation.reviewer": "Translation share hone se pehle kaun check karega?",
  "other.done": "Kaam poora hone par kaisa dikhna chahiye?",
};

export const hinglishParts: Record<string, Record<string, string>> = {
  "video.length": { count: "Kitne videos chahiye?", length: "Har video kitna lamba ho?" },
  "writing.length": { count: "Kitne pieces chahiye?", length: "Har piece kitna lamba ho?" },
  "social.count": { count: "Kitne posts chahiye?", platforms: "Posts kis platform ke liye hain?", run: "Posts kitne hafte ya mahine chalenge?" },
};
