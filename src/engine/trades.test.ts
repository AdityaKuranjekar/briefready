import { describe, expect, it } from "vitest";
import { extractWithRules } from "../extract/rules";
import { replyText } from "../reply";
import { answerDecision, buildBrief, settlesDecision } from "./buildBrief";
import { checkTradeCase, type TradeCase } from "./tradeCases";

const read = (source: string) => buildBrief(source, extractWithRules(source));
const questionIds = (brief: ReturnType<typeof read>) => [...brief.questions, ...brief.laterQuestions].map(({ id }) => id);

const examples = [
  ["Need a clean logo for a gym.", ["logo.use", "logo.deliverables", "logo.reference"]],
  ["We need a short video for an app launch.", ["video.length", "video.footage", "video.channel"]],
  ["Please write articles for a clinic.", ["writing.topics", "writing.length", "writing.reviewer"]],
  ["We need product photos.", ["photo.count", "photo.location", "photo.use"]],
  ["We need monthly posts.", ["social.count", "social.captions", "deadline.date"]],
] as const;

describe("questions follow the requested work", () => {
  it.each(examples)("%s", (message, expected) => {
    const brief = read(message);
    expect(brief.questions.map(({ id }) => id)).toEqual(expected);
    for (const question of brief.questions) expect(replyText(brief)).toContain(question.ask);
  });

  it.each([
    ["website", "Build a website for the clinic.", "pages."],
    ["website", "Can you make a landing page for our app?", "pages."],
    ["website", "bhai website banana hai", "pages."],
    ["website", "site chahiye!! clean wala", "pages."],
    ["app", "Build an app for our gym.", "app."],
    ["app", "Can you make an Android app for a photography studio?", "app."],
    ["app", "bhai app bana do pls", "app."],
    ["app", "android app chahiye!!", "app."],
    ["design", "We need a poster for a film.", "logo."],
    ["design", "Can you design a label for our product?", "logo."],
    ["design", "gym ka logo bana do pls", "logo."],
    ["design", "app ka poster chahiye yaar", "logo."],
    ["video", "We need a short video for an app launch.", "video."],
    ["video", "Edit a video about our website.", "video."],
    ["video", "app launch ke liye ek reel chahiye", "video."],
    ["video", "insta pe reel bana do pls", "video."],
    ["social", "We need monthly posts for Instagram.", "social."],
    ["social", "Make weekly posts about our app.", "social."],
    ["social", "har mahine Insta posts chahiye", "social."],
    ["social", "website ke liye social media posts bana do", "social."],
    ["writing", "Please write articles for a clinic.", "writing."],
    ["writing", "We need blog posts about photography.", "writing."],
    ["writing", "clinic ke liye articles likh do", "writing."],
    ["writing", "website ke liye copywriting chahiye pls", "writing."],
    ["photo", "We need product photos.", "photo."],
    ["photo", "Please shoot photos for our new website.", "photo."],
    ["photo", "products ka photoshoot chahiye bhai", "photo."],
    ["photo", "app ke liye product photos kheench do", "photo."],
    ["other", "Build a mortgage calculator.", "other."],
    ["other", "We need an integration.", "other."],
    ["translation", "translation chahiye yaar", "translation."],
    ["other", "calculator chahiye!!", "other."],
  ])("%s: %s", (_work, message, expected) => {
    const brief = read(message);
    const questions = questionIds(brief);
    const tradeQuestions = questions.filter((id) => /^(?:pages|app|logo|video|social|writing|photo|document|translation|other)\./.test(id));
    expect(tradeQuestions.length).toBeGreaterThan(0);
    expect(tradeQuestions.every((id) => id.startsWith(expected))).toBe(true);
    if (expected !== "pages." && expected !== "app.") expect(questions).not.toContain("content.who");
    expect(brief.questions.length).toBeLessThanOrEqual(3);
    for (const item of brief.items.filter(({ place }) => place === "clear")) {
      expect(item.evidence.length).toBeGreaterThan(0);
      for (const { start, end, quote } of item.evidence) expect(message.slice(start, end)).toBe(quote);
    }
  });

  it.each([
    ["Need a logo and website.", ["logo.use", "pages.list"]],
    ["website aur logo dono bana do", ["pages.list", "logo.use"]],
    ["Please write articles and take product photos for our website.", ["writing.topics", "photo.count"]],
    ["We need a video for the app launch and a website for the gym.", ["video.length", "pages.list"]],
  ] as const)("keeps both requested jobs in %s", (message, expected) => {
    const ids = questionIds(read(message));
    expect(ids.filter((id) => /^(?:app\.platform|pages\.list|logo\.use|writing\.topics|photo\.count|video\.length)$/.test(id)).sort()).toEqual([...expected].sort());
  });

  it("ignores subject-only types in model points too", () => {
    const source = "Need a short video for an Android app launch and Instagram.";
    const brief = buildBrief(source, [
      { type: "app", title: "Android app", quote: "Android app", settles: [{ decisionId: "app.platform", quote: "Android app" }] },
      { type: "social", title: "Instagram", quote: "Instagram", settles: [] },
      { type: "video", title: "Short video", quote: "short video", settles: [] },
    ]);
    expect(questionIds(brief)).not.toContain("app.features");
    expect(questionIds(brief)).not.toContain("social.count");
    expect(brief.items.some(({ type }) => type === "app" || type === "social")).toBe(false);
  });

  it.each([
    ["Need a video about our app and website.", ["app", "pages"]],
    ["Our website is live. We need a logo.", ["pages"]],
    ["Please edit a short video about Android.", ["app"]],
    ["Write a video script for our app launch.", ["video", "app"]],
    ["Translate our website into Hindi.", ["pages"]],
    ["Write articles about online payments and booking forms.", ["payments", "booking", "form"]],
    ["Need a video for the app launch. App bhi bana do.", []],
  ] as const)("keeps incidental mentions out of the work in %s", (message, excluded) => {
    const brief = read(message);
    for (const type of excluded) expect(brief.items.some((item) => item.type === type)).toBe(false);
    if (!excluded.length) expect(questionIds(brief)).toContain("app.features");
  });

  it("keeps work the model missed or called generic content", () => {
    const source = "Need product photos for the website.";
    const brief = buildBrief(source, [{ type: "content", title: "Photos", quote: "product photos", settles: [] }]);
    expect(brief.questions.map(({ id }) => id)).toEqual(["photo.count", "photo.location", "deadline.date"]);
    expect(brief.items.find(({ type }) => type === "photo")).toMatchObject({
      place: "waiting", evidence: [
        { start: 5, end: 19, quote: "product photos" },
        { start: 13, end: 35, quote: "photos for the website" },
      ],
    });
  });
});

describe("date and evidence", () => {
  it.each(["ASAP", "for Diwali", "before wedding season", "for the app launch", "for the opening", "festival se pehle", "jaldi"])(
    "asks for a date ahead of assets with %s", (event) => {
      const brief = read(`Need a website ${event}.`);
      expect(brief.questions.map(({ id }) => id)).toEqual(["pages.list", "deadline.date", "content.who"]);
    },
  );

  it("keeps a delivery date the client actually gives", () => {
    const brief = read("Need a website for the opening, please deliver by 15 February.");
    expect(questionIds(brief)).not.toContain("deadline.date");
    expect(replyText(brief)).toContain("You’d like it by 15 February.");
  });

  it("does not settle the delivery date with the name of a festival", () => {
    const source = "Need a website before Diwali";
    const brief = buildBrief(source, [{ type: "deadline", title: "Before Diwali", quote: "before Diwali",
      settles: [{ decisionId: "deadline.date", quote: "before Diwali" }] }]);
    expect(brief.items.find(({ type }) => type === "deadline")?.place).toBe("waiting");
    expect(settlesDecision("deadline.date", "before Diwali")).toBe(false);
    expect(questionIds(brief).slice(0, 3)).toEqual(["pages.list", "deadline.date", "content.who"]);
  });

  it.each([
    ["We need two 500-word articles about diabetes. Our doctor will check the facts.", "writing",
      ["writing.topics", "writing.length", "writing.reviewer"]],
    ["Need product photos for 12 products. Shoot at our studio. Photos are for the online shop.", "photo",
      ["photo.count", "photo.location", "photo.use"]],
    ["Two 30-second reels. Footage hum denge. Instagram pe post karenge.", "video",
      ["video.length", "video.footage", "video.channel"]],
    ["Need 3 Instagram posts. Captions hum likhenge.", "social", ["social.count", "social.captions"]],
    ["Need a logo for print. Deliver SVG and PNG. We like Nike.", "logo", ["logo.use", "logo.deliverables", "logo.reference"]],
  ] as const)("uses specific answers in %s", (message, type, ids) => {
    const brief = read(message);
    for (const id of ids) expect(questionIds(brief)).not.toContain(id);
    const item = brief.items.find((entry) => entry.type === type);
    expect(item?.place).toBe("clear");
    for (const { start, end, quote } of item?.evidence ?? []) expect(message.slice(start, end)).toBe(quote);
  });

  it("does not accept a guess, a vague topic or the wrong unit as a writing answer", () => {
    const source = "Need articles about something. We have 12 doctors.";
    const brief = buildBrief(source, [
      { type: "writing", title: "Articles", quote: "articles", settles: [
        { decisionId: "writing.topics", quote: "articles about something" },
        { decisionId: "writing.length", quote: "12 doctors" },
        { decisionId: "writing.reviewer", quote: "Our doctor will check the facts" },
      ] },
    ]);
    expect(brief.items.find(({ type }) => type === "writing")).toMatchObject({
      place: "waiting", openDecisions: ["writing.topics", "writing.length", "writing.reviewer"],
    });
  });

  it("does not use an existing file as proof of a requested file format", () => {
    const source = "Need a logo for print. We like Nike. Our old artwork is in SVG.";
    const brief = buildBrief(source, [
      { type: "logo", title: "Logo", quote: "logo", settles: [{ decisionId: "logo.deliverables", quote: "SVG" }] },
    ]);
    expect(brief.items.find(({ type }) => type === "logo")).toMatchObject({ place: "waiting", openDecisions: ["logo.deliverables"] });
  });

  it("does not count store inventory as the number of products to photograph", () => {
    const brief = read("Need product photos. We sell 12 products.");
    expect(questionIds(brief)).toContain("photo.count");
  });

  it.each([
    ["writing.topics", "nice topics"],
    ["writing.length", "short"],
    ["writing.reviewer", "someone"],
    ["photo.count", "a few products"],
    ["photo.location", "somewhere"],
    ["photo.use", "wherever works"],
    ["logo.deliverables", "whatever files"],
    ["video.footage", "as usual"],
    ["video.channel", "anywhere"],
    ["social.captions", "pata nahi"],
  ])("keeps %s open for the vague answer %j", (id, answer) => {
    expect(settlesDecision(id, answer)).toBe(false);
  });
});

describe("Reported trade mistakes", () => {
  const messages: TradeCase[] = [
    ["Need photos of our products for the catalogue. Clean look. Next week.", "photo", "photo.count photo.location deadline.date", "content.who", "Next week"],
    ["Hi, need a simple logo for my gym. Make it premium. Need it by Friday.", "logo", "logo.use logo.deliverables deadline.date", "content.who logo.exists", "by Friday"],
    ["Around 10 articles", "writing", "writing.length /how long/", "/how many pieces/ content.who"],
    ["about 12 slides", "document", "document.content document.use", "document.count content.who"],
    ["3 reels", "video", "video.length /how long/", "/how many videos/"],
    ["5 posts a week", "social", "social.count /how many weeks/ /platforms/", "/how many posts/"],
    ["I need a presentation designed", "document", "document.count document.content document.use", "other.done content.who"],
    ["Please translate our website to Hindi", "translation", "translation.scope translation.reviewer", "translation.languages pages.list content.who"],
    ["Please edit some videos. clips hum denge", "video", "video.length video.channel", "video.footage"],
    ["Hi! We need a short video for our gym's opening. We'll send the clips and the logo. Something catchy. Need it by 20 January.", "video", "video.length video.channel", "video.footage logo.use logo.exists"],
    ["Need a landing page. We'll provide the text, photos and logo.", "pages", "pages.list", "logo.use app.features"],
    ["We'll send the clips and need a logo too. Please edit a reel.", "logo video", "logo.use video.length", "photo.count video.footage"],
    ["I will share the photos and please design a logo", "logo", "logo.use", "photo.count"],
    ["Edit some reels. We will send the clips", "video", "video.length video.channel", "video.footage"],
  ];
  it.each(messages.map((entry) => ({ entry })))("$entry.0", ({ entry }) => {
    expect(checkTradeCase(entry)).toEqual([]);
  });

  it("does not turn an unrelated number, a range or an English imperative into an agreed count", () => {
    for (const source of ["Need reels for 5 stores. 20 seconds each.", "Need 2-3 reels, 20 seconds each.", "Do 30-second reels.",
      "Need reels, 20 seconds each. We will send 3 videos as source material."]) {
      expect(read(source).questions.find(({ id }) => id === "video.length")?.ask).toBe("How many videos do you need?");
      expect(read(source).items.find(({ type }) => type === "video")?.place).toBe("waiting");
    }
  });

  it("attaches a count fragment to the document named just before it", () => {
    const brief = read("Please format a report. Around 12 pages.");
    expect(questionIds(brief)).not.toContain("pages.list");
    expect(questionIds(brief)).not.toContain("document.count");
    expect(brief.items.find(({ type }) => type === "document")?.evidence.map(({ quote }) => quote))
      .toContain("Around 12 pages");
  });

  it("accepts the length without asking again for the stated count", () => {
    const brief = read("Around 10 articles. Need articles about ceramic glazes. Our editor will check the facts.");
    const answer = answerDecision(brief, "writing.length", "500 words each");
    expect(questionIds(answer)).not.toContain("writing.length");
  });

  it("keeps recurrence open after a client supplies the platform", () => {
    const brief = read("Need 5 posts a week.");
    const answer = answerDecision(brief, "social.count", "Instagram");
    const question = answer.questions.find(({ id }) => id === "social.count");
    expect(question?.ask).toBe("How many weeks or months should the posts run for?");
    expect(answer.items.find(({ type }) => type === "social")?.place).toBe("waiting");
    expect(answerDecision(answer, "social.count", "4 weeks").items.find(({ type }) => type === "social")?.openDecisions)
      .not.toContain("social.count");
  });

  it("keeps a relative date unclear even when the model or a typed reply tries to settle it", () => {
    const source = "Need a logo by Friday.";
    const brief = buildBrief(source, [{ type: "deadline", title: "Finish by Friday", quote: "by Friday",
      settles: [{ decisionId: "deadline.date", quote: "by Friday" }] }]);
    expect(brief.items.find(({ type }) => type === "deadline")).toMatchObject({ label: "unclear", place: "waiting" });
    expect(replyText(brief)).toContain("You said “by Friday”. Which date is that?");
    expect(answerDecision(brief, "deadline.date", "next Friday")).toBe(brief);
    expect(answerDecision(brief, "deadline.date", "15 January").items.find(({ type }) => type === "deadline")?.place).toBe("clear");
  });

  it("rejects model work types that describe the object of a translation", () => {
    const source = "Our website needs translating into Hindi.";
    const brief = buildBrief(source, [
      { type: "pages", title: "Website", quote: "Our website", settles: [] },
      { type: "other", title: "Translating", quote: "translating", settles: [] },
    ]);
    expect(brief.items.filter(({ evidence }) => evidence.length).map(({ type }) => type)).toEqual(["translation"]);
  });

  it("leaves hedged assets, counts and design preferences open", () => {
    const video = read("Need reels. Maybe three reels. Clips hum denge if possible.");
    expect(questionIds(video)).toContain("video.footage");
    expect(video.questions.find(({ id }) => id === "video.length")?.ask).toContain("How many videos");
    for (const source of ["Need a premium logo.", "Need a few slides.", "Translate it into whichever language."]) {
      expect(read(source).items.some(({ place }) => place === "clear")).toBe(false);
    }
  });
});
