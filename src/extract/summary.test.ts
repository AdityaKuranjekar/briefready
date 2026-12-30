import { expect, it } from "vitest";
import { honestTitle } from "./run";
import { checkDetails } from "./proposals";

const kept = (message: string, summary: string) => checkDetails(message, { summary }).summary;

it("keeps a good opening and drops only the budget from it", () => {
  const message = "Voice over for a 90 second explainer video, Hindi, female voice, script is ready. Budget is around 5k";
  expect(kept(message, "So you need a voice over for a 90 second explainer video in Hindi with a female voice, your script is ready, and your budget is around 5k."))
    .toBe("So you need a voice over for a 90 second explainer video in Hindi with a female voice, your script is ready.");
});

it("accepts the client's verb as a noun, but not a broken sentence or an added fact", () => {
  const message = "Can you proofread my PhD thesis? 180 pages, submission is on 30 January";
  expect(kept(message, "So you need proofreading for your PhD thesis, 180 pages, ready by 30 January.")).toBeDefined();
  expect(kept(message, "So you need proofread your PhD thesis, 180 pages, ready by 30 January.")).toBeUndefined();
  expect(kept(message, "So you need formatting and proofreading for your PhD thesis, 180 pages, ready by 30 January.")).toBeUndefined();
});

it("refuses a number or a name the client never wrote", () => {
  const message = "We need a short video for our gym";
  expect(kept(message, "So you need a short video for your gym.")).toBeDefined();
  expect(kept(message, "So you need a 30 second short video for your gym.")).toBeUndefined();
  expect(kept(message, "So you need a short video for your Fitzone gym.")).toBeUndefined();
  expect(honestTitle("30 second video", "a short video")).toBe("A short video");
  expect(honestTitle("Fitzone video", "a short video")).toBe("A short video");
});
