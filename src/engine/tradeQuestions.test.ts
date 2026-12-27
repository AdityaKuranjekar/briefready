// Expectations were frozen before running the baseline. The rules went from 18/60 to 60/60.
import { describe, expect, it } from "vitest";
import { checkTradeCase, type TradeCase } from "./tradeCases";

// Each row gives the work types, required questions (IDs or wording), and forbidden questions.
// “mixed” rows request multiple jobs. “subject” rows mention another trade as an input or topic.
const cases: TradeCase[] = [
  // Website
  ["Could you put together a microsite for our nursery?", "pages", "pages.list content.who", "app.features"],
  ["Websiet bnana hai bakery ke liye", "pages", "pages.list content.who", "other.done"],
  ["Landing page chahye, Home section baad mein decide karenge", "pages", "pages.list", "app.features"],
  ["A one-pager would be perfect for the pop-up.", "pages", "content.who", "pages.list app.features"],
  // App
  ["An app for tracking homework, could you develop it?", "app", "app.features app.platform", "pages.list"],
  ["Ek iPhone app banwana hai bill split karne ko", "app", "app.features", "app.platform pages.list"],
  ["Ap chahiye for gym members, Android pe", "app", "app.features", "app.platform pages.list"],
  ["Could you build a browser-only app to track rentals?", "app", "app.features", "app.platform pages.list"],
  // Design
  ["Brand identity chahye, premium feel.", "logo", "logo.use logo.reference", "content.who logo.exists"],
  ["Lgo bna do, minimalist wala.", "logo", "logo.use logo.deliverables", "content.who logo.exists"],
  ["Could you redesign the label before Tuesday?", "logo", "logo.use deadline.date", "content.who pages.list", "before Tuesday"],
  ["Hi! A premium logo for a climbing club, please.", "logo", "logo.reference", "content.who logo.exists"],
  // Video and footage
  ["Please cut 4 reels for the fundraiser. We'll supply the raw clips.", "video", "video.length /how long/", "video.footage /how many videos/"],
  ["Do reels bana do. Raw clips hum bhejenge.", "video", "video.length /how long/", "video.footage /how many videos/"],
  ["Ek reel edit kar do. Hum clips bhej denge.", "video", "video.channel", "video.footage"],
  ["We need 25-second reels for the opening.", "video", "video.length /how many/", "/how long/ content.who"],
  // Social
  ["Design six LinkedIn posts.", "social", "social.captions", "social.count logo.use"],
  ["Paanch posts har hafte bana do", "social", "social.count /how many weeks/ /platform/", "/how many posts/ content.who"],
  ["Insta ke liye teen posts bna do, captions hum likhenge", "social", "deadline.date", "social.count social.captions"],
  ["Create four posts for our workshop.", "social", "social.count /platform/", "/how many posts/ pages.list"],
  // Writing
  ["Roughly twelve articles for our journal.", "writing", "writing.length /how long/ writing.reviewer", "/how many pieces/ content.who"],
  ["Kareeb 8 articals likh do", "writing", "writing.length /how long/", "/how many pieces/ other.done"],
  ["Blog posts likhne hain, 700 words each", "writing", "writing.length /how many pieces/", "/how long/ social.count"],
  ["Please draft 6 short press releases.", "writing", "writing.length /how long/", "/how many pieces/ content.who"],
  // Photography
  ["Could you take some pictures of the ceramics for a printed catalogue?", "photo", "photo.count photo.location photo.use", "content.who pages.list"],
  ["Tasveerein jewellery ki kheench do pls", "photo", "photo.count photo.location", "content.who other.done"],
  ["Need pics of our new trainers for a lookbook.", "photo", "photo.count photo.use", "content.who other.done"],
  ["Our mugs need photographing before next week.", "photo", "photo.count deadline.date", "content.who", "before next week"],
  // Documents
  ["Please lay out a pitch deck for the investor meeting.", "document", "document.count document.content document.use", "other.done content.who"],
  ["Prsentation bana do, around 14 slides", "document", "document.content document.use", "document.count other.done"],
  ["Report format kar do pls", "document", "document.content document.use", "other.done content.who"],
  ["Could you design the slides for us? We will provide the content.", "document", "document.count document.use", "document.content content.who"],
  // Translation
  ["Please translate the onboarding handbook into Bengali.", "translation", "translation.scope translation.reviewer", "translation.languages other.done"],
  ["Manual ka translaton chahye", "translation", "translation.scope translation.languages translation.reviewer", "other.done document.count"],
  ["Korean mein translate kar do pls", "translation", "translation.scope translation.reviewer", "translation.languages other.done"],
  ["Can you translate the menu? Our editor will review the translation.", "translation", "translation.scope translation.languages", "translation.reviewer other.done"],
  // Other
  ["Can you set up a dashboard for the warehouse?", "other", "other.done", "pages.list content.who"],
  ["CRM integrashun chahiye yaar", "other", "other.done", "app.features content.who"],
  ["Calculator banana hai membership fees ka", "other", "other.done", "pages.list content.who"],
  ["Please audit our import process.", "other", "other.done", "pages.list app.features"],
  // Mixed
  ["Make a brochure and translate the warranty.", "logo translation", "logo.deliverables translation.languages", "pages.list content.who"],
  ["Website aur ek poster bna do", "pages logo", "pages.list logo.use content.who", "app.features"],
  ["Cut the film and photograph the new desk range.", "video photo", "video.length photo.count", "content.who pages.list"],
  ["Articles likh do plus a pitch deck for sales", "writing document", "writing.length document.content", "content.who other.done"],
  ["Need Instagram posts and an iPhone app.", "social app", "social.captions app.features", "app.platform pages.list"],
  ["Translate the guide and lay out a presentation.", "translation document", "translation.languages document.count", "other.done content.who"],
  ["Product pictures chahiye aur 2 articles likh do", "photo writing", "photo.count writing.length", "content.who /how many pieces/"],
  ["Build an app and take photos of our team.", "app photo", "app.features photo.location", "pages.list"],
  ["Need a pitch deck, and please create a logo.", "document logo", "document.count logo.use", "other.done content.who"],
  ["Build a dashboard and write blog posts.", "other writing", "other.done writing.topics", "social.count content.who"],
  // Subject traps
  ["Our website needs translating into Urdu.", "translation", "translation.scope translation.reviewer", "pages.list content.who"],
  ["App ka demo video edit kar do", "video", "video.length video.footage", "app.features content.who"],
  ["Need posters featuring screenshots from our app.", "logo", "logo.use logo.reference", "app.features content.who"],
  ["Write an article comparing our website and app.", "writing", "writing.length", "pages.list app.features content.who"],
  ["Can you create a presentation about web payments?", "document", "document.content document.count", "payments.how other.done"],
  ["Our logo ke baare mein reel bna do", "video", "video.length video.channel", "logo.use logo.exists"],
  ["Please translate the slides for our workshop.", "translation", "translation.languages translation.scope", "document.count content.who"],
  ["Take photos for the website launch. Need them on Thursday.", "photo", "photo.count deadline.date", "pages.list content.who", "on Thursday"],
  ["Need a landing page for our new video series.", "pages", "pages.list content.who", "video.length"],
  ["Make an app for browsing photos of second-hand books.", "app", "app.features", "photo.count writing.length"],
];

describe("The rules tuning set", () => {
  it.each(cases.map((entry, index) => ({ entry, index: index + 1 })))("$index $entry.0", ({ entry }) => {
    expect(checkTradeCase(entry)).toEqual([]);
  });
});
