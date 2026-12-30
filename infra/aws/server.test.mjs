// The AWS adapter against a fake DynamoDB. Nothing here reaches AWS. Run with: node --test infra/aws/server.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { createApp, dynamoCounter, signRequest, toLambdaResult } from "./server.mjs";

/** Enough of DynamoDB for the two calls the counter makes, including the condition. */
function table() {
  const items = new Map();
  const calls = [];
  const send = async (operation, input) => {
    calls.push(operation);
    const key = input.Key.k.S;
    if (operation === "GetItem") return items.has(key) ? { Item: { n: { N: String(items.get(key)) } } } : {};
    const values = input.ExpressionAttributeValues;
    const current = items.get(key);
    const fits = current === undefined ? input.ConditionExpression.includes("attribute_not_exists") : current <= Number(values[":room"].N);
    if (!fits) throw Object.assign(new Error("refused"), { name: "ConditionalCheckFailedException" });
    items.set(key, (current ?? 0) + Number(values[":amount"].N));
    return {};
  };
  return { send, items, calls };
}
const later = Date.now() + 60_000;

test("counts up to the limit and no further", async () => {
  const counter = dynamoCounter(table().send);
  assert.equal(await counter.take("a", 0, 2, later), true);
  assert.equal(await counter.take("a", 0, 2, later), true);
  assert.equal(await counter.take("a", 0, 2, later), false);
  assert.equal(await counter.read("a", 0), 2);
});
test("an amount over the limit is refused on an empty window", async () => {
  const counter = dynamoCounter(table().send);
  assert.equal(await counter.take("spend", 0, 10, later, 11), false);
  assert.equal(await counter.read("spend", 0), 0);
});
test("a slot can be given back, and each window starts at zero", async () => {
  const counter = dynamoCounter(table().send);
  await counter.take("a", 0, 1, later);
  await counter.take("a", 0, Number.MAX_SAFE_INTEGER, later, -1);
  assert.equal(await counter.read("a", 0), 0);
  assert.equal(await counter.read("a", 1), 0);
});
test("another DynamoDB error is not read as a full window", async () => {
  const counter = dynamoCounter(async () => {
    throw new Error("down");
  });
  await assert.rejects(counter.take("a", 0, 1, later));
});

const signed = () =>
  signRequest({
    region: "ap-south-1",
    service: "dynamodb",
    target: "DynamoDB_20120810.GetItem",
    body: "{}",
    credentials: { accessKeyId: "id", secretAccessKey: "not-a-key", sessionToken: "t" },
    now: new Date("2026-12-30T00:00:00Z"),
  });
test("requests are signed for the right day, region and service", () => {
  const { url, headers } = signed();
  assert.equal(url, "https://dynamodb.ap-south-1.amazonaws.com/");
  assert.match(
    headers.authorization,
    /^AWS4-HMAC-SHA256 Credential=id\/20261230\/ap-south-1\/dynamodb\/aws4_request, SignedHeaders=content-type;host;x-amz-date;x-amz-security-token;x-amz-target, Signature=[0-9a-f]{64}$/,
  );
});

const assets = { fetch: async () => new Response("<!doctype html>") };
const app = (extra = {}) => createApp({ env: { PUBLIC_ORIGIN: "https://site.test", ...extra }, assets, logger: () => {} });

test("health and security headers work through the adapter", async () => {
  const response = await app()(new Request("http://internal/api/health"), "192.0.2.1");
  assert.deepEqual(await response.json(), { ok: true, ai: false });
  assert.equal(response.headers.get("x-frame-options"), "DENY");
});
test("the public origin is the one a browser must send", async () => {
  const post = (origin) =>
    app()(
      new Request("http://internal/api/extract", {
        method: "POST",
        headers: { Origin: origin, "Content-Type": "application/json" },
        body: JSON.stringify({ text: "Need a one-page site." }),
      }),
      "192.0.2.1",
    );
  assert.equal((await post("https://evil.test")).status, 403);
  assert.equal((await post("https://site.test")).status, 503);
});
test("with an origin secret, only CloudFront gets in", async () => {
  const handle = app({ ORIGIN_SECRET: "s1" });
  assert.equal((await handle(new Request("http://internal/"), "a")).status, 403);
  assert.equal((await handle(new Request("http://internal/", { headers: { "x-origin-secret": "s1" } }), "a")).status, 200);
});
test("one network is refused after 60 API requests a minute", async () => {
  const handle = app();
  let last;
  for (let i = 0; i < 61; i++) last = await handle(new Request("http://internal/api/health"), "192.0.2.9");
  assert.equal(last.status, 429);
});
test("a Lambda answer keeps the bytes", async () => {
  const result = await toLambdaResult(new Response(new Uint8Array([0, 255]), { status: 201, headers: { "x-a": "b" } }));
  assert.deepEqual(result, { statusCode: 201, headers: { "x-a": "b" }, body: "AP8=", isBase64Encoded: true });
});
