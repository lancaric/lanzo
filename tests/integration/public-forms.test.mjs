import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { createRequire } from "node:module";
import { test } from "node:test";
import { URL } from "node:url";
import { publicForms } from "../../apps/api/dist/public-forms.js";

const express = createRequire(
  new URL("../../apps/api/package.json", import.meta.url),
)("express");
const origin = "https://lanzo.example";
const message = {
  locale: "sk",
  email: "  owner+test@example.test ",
  name: "  Žofia ",
  message: " Prvý riadok\r\nDruhý riadok ",
  submissionId: randomUUID(),
};

async function fixture(t, settings) {
  const app = express();
  app.use("/api", publicForms(settings));
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const url = "http://127.0.0.1:" + server.address().port + "/api";
  return (path, body, headers = {}) =>
    globalThis.fetch(url + path, {
      method: "POST",
      headers: { origin, "content-type": "application/json", ...headers },
      body: typeof body === "string" ? body : JSON.stringify(body),
    });
}

test("the public forms return unavailable while their services are gated", async (t) => {
  const post = await fixture(t);
  for (const path of ["/contact", "/newsletter/subscribe"]) {
    const response = await post(path, "{");
    assert.equal(response.status, 503);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.equal(response.headers.get("x-robots-tag"), "noindex");
    assert.deepEqual(await response.json(), { error: "form_unavailable" });
  }
});

test("contact validates, normalizes and isolates the message from newsletter opt-in", async (t) => {
  const messages = [];
  const signups = [];
  const post = await fixture(t, {
    origin,
    contact: async (input) => {
      messages.push(input);
    },
    newsletter: async (input) => {
      signups.push(input);
    },
  });
  const accepted = await post("/contact", message);
  assert.equal(accepted.status, 202);
  assert.deepEqual(await accepted.json(), { status: "accepted" });
  assert.deepEqual(messages, [
    {
      ...message,
      email: "owner+test@example.test",
      name: "Žofia",
      message: "Prvý riadok\nDruhý riadok",
    },
  ]);
  assert.equal(signups.length, 0);

  for (const change of [
    { name: "Žofia\nBcc: other@example.test" },
    { message: "    " },
    { email: "not-an-address" },
    { optIn: true },
  ]) {
    const rejected = await post("/contact", { ...message, ...change });
    assert.equal(rejected.status, 400);
    assert.deepEqual(await rejected.json(), { error: "invalid_submission" });
  }
  assert.equal(messages.length, 1);
});

test("only explicit opt-in reaches the independent newsletter handler", async (t) => {
  const signups = [];
  const post = await fixture(t, {
    origin,
    newsletter: async (input) => {
      signups.push(input);
    },
  });
  const input = { email: "updates+test@example.test", locale: "en" };
  for (const optIn of [undefined, false, "true"]) {
    assert.equal(
      (await post("/newsletter/subscribe", { ...input, optIn })).status,
      400,
    );
  }
  const trapped = await post("/newsletter/subscribe", {
    ...input,
    optIn: true,
    website: "bot",
  });
  assert.equal(trapped.status, 202);
  assert.equal(signups.length, 0);
  const request = await post("/newsletter/subscribe", {
    ...input,
    optIn: true,
  });
  assert.equal(request.status, 202);
  assert.deepEqual(await request.json(), await trapped.json());
  assert.deepEqual(signups, [{ ...input, optIn: true }]);
});

test("origin, content type, size and parsing failures stop before contact delivery", async (t) => {
  let deliveries = 0;
  const post = await fixture(t, {
    origin,
    contact: async () => {
      deliveries++;
    },
  });
  assert.equal(
    (await post("/contact", message, { origin: "https://other.example" }))
      .status,
    403,
  );
  assert.equal(
    (await post("/contact", message, { "content-type": "text/plain" })).status,
    415,
  );
  assert.equal(
    (await post("/contact", message, { "content-encoding": "gzip" })).status,
    415,
  );
  assert.equal((await post("/contact", "{")).status, 400);
  assert.equal(
    (await post("/contact", { ...message, message: "x".repeat(33_000) }))
      .status,
    413,
  );
  assert.equal(deliveries, 0);
});

test("throttling counts forwarded-address changes as the same client with the default proxy setup", async (t) => {
  let deliveries = 0;
  const post = await fixture(t, {
    origin,
    contact: async () => {
      deliveries++;
    },
  });
  for (let attempt = 0; attempt < 5; attempt++) {
    const response = await post(
      "/contact",
      { ...message, submissionId: randomUUID() },
      {
        "x-forwarded-for": "192.0.2." + (attempt + 1),
      },
    );
    assert.equal(response.status, 202);
  }
  const blocked = await post("/contact", message, {
    "x-forwarded-for": "192.0.2.50",
  });
  assert.equal(blocked.status, 429);
  assert.ok(Number(blocked.headers.get("retry-after")) > 0);
  assert.equal(deliveries, 5);
});

test("a delivery failure returns a retryable result without exposing provider details", async (t) => {
  const post = await fixture(t, {
    origin,
    contact: async () => {
      throw new Error("private provider response");
    },
  });
  const response = await post("/contact", message);
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "form_unavailable" });
});
