import { test } from "node:test";
import assert from "node:assert/strict";
import { server } from "./local.js";
import { createApp } from "./leap.js";

const input = {
  prompt: "lake",
  ratio: "16:9",
  duration: 4,
  type: "image/png",
  frame: "aGVsbG8=",
};
test("loopback demo guards the server, quotes and returns a sample", async (t) => {
  const app = server(
    createApp(null, () => assert.fail("demo made an external request")),
  );
  await new Promise((resolve) => app.listen(0, "127.0.0.1", resolve));
  t.after(() => app.close());
  const origin = "http://127.0.0.1:" + app.address().port;
  const post = async (path, data) =>
    (
      await fetch(origin + path, {
        method: "POST",
        headers: { origin, "Content-Type": "application/json" },
        body: JSON.stringify(data),
      })
    ).json();
  for (const path of ["/.env", "/leap.js", "/server.js"])
    assert.equal((await fetch(origin + path)).status, 403);
  assert.equal(
    (
      await fetch(origin + "/start", {
        method: "POST",
        headers: {
          origin: "https://example.com",
          "Content-Type": "application/json",
        },
      })
    ).status,
    403,
  );
  assert.ok((await post("/quote", {})).error);
  const quote = await post("/quote", input);
  assert.equal(quote.cost, "0.00");
  assert.equal((await post("/start", quote)).status, "queued");
  await new Promise((r) => setTimeout(r, 4800));
  assert.equal((await post("/status", quote)).url, "/sample.mp4");
});
test("price change prevents a paid request", async () => {
  let calls = 0;
  const action = createApp("example", async (url) => {
    if (url.endsWith("/files"))
      return Response.json({ id: "file_" + "b".repeat(24) });
    assert.ok(url.endsWith("/quotes"));
    return Response.json({ cost_usd: ++calls === 1 ? "0.10" : "0.20" });
  });
  const quote = await action("/quote", input);
  await assert.rejects(action("/start", quote), /price changed/);
});
test("a lost response reuses the idempotency key and the original body", async () => {
  const keys = [];
  const action = createApp("example", async (url, opts) => {
    assert.equal(opts.headers.Authorization, "Bearer example");
    if (url.endsWith("/files")) {
      assert.ok(Buffer.isBuffer(opts.body));
      return Response.json({ id: "file_" + "b".repeat(24) });
    }
    if (url.endsWith("/quotes")) {
      assert.equal(
        JSON.parse(opts.body).input.first_frame,
        "file_" + "b".repeat(24),
      );
      assert.equal(JSON.parse(opts.body).input.audio, false);
    }
    if (url.endsWith("/quotes")) return Response.json({ cost_usd: "0.06" });
    if (url.endsWith("/generations")) {
      keys.push(opts.headers["Idempotency-Key"]);
      assert.equal(JSON.parse(opts.body).input.prompt, "lake");
      if (keys.length === 1) throw new Error("timeout");
      return Response.json({ id: "gen_" + "a".repeat(24) });
    }
    return Response.json({
      status: "succeeded",
      output: [{ url: "https://example.org/result" }],
      usage: { cost_usd: "0.06" },
    });
  });
  const quote = await action("/quote", input);
  await assert.rejects(action("/start", quote), /timeout/);
  assert.equal(
    (await action("/start", { ...quote, prompt: "other" })).status,
    "succeeded",
  );
  await action("/start", quote);
  assert.deepEqual(keys, [quote.token, quote.token]);
});

test("a definitive rejection releases only the uploaded source", async () => {
  const id = "file_" + "p".repeat(24);
  const deleted = [];
  const action = createApp("example", async (url, opts) => {
    if (opts.method === "DELETE") {
      deleted.push(url);
      return Response.json({ id, deleted: true });
    }
    if (url.endsWith("/files")) return Response.json({ id });
    if (url.endsWith("/quotes")) return Response.json({ cost_usd: "0.10" });
    return new Response("private", { status: 402 });
  });
  const q = await action("/quote", input);
  await assert.rejects(action("/start", q), /credit/);
  assert.deepEqual(deleted, ["https://api.tryleap.ai/v1/files/" + id]);
  await assert.rejects(action("/start", q));
});

test("a lost response keeps the same key even if a later quote would cost more", async () => {
  let prices = 0;
  const keys = [];
  const action = createApp("example", async (url, opts) => {
    if (url.endsWith("/files"))
      return Response.json({ id: "file_" + "p".repeat(24) });
    if (url.endsWith("/quotes"))
      return Response.json({ cost_usd: ++prices <= 2 ? "0.10" : "0.20" });
    if (url.endsWith("/generations")) {
      keys.push(opts.headers["Idempotency-Key"]);
      if (keys.length === 1) throw Error("lost response");
      return Response.json({ id: "gen_" + "a".repeat(24) });
    }
    return Response.json({ status: "running" });
  });
  const q = await action("/quote", input);
  await assert.rejects(action("/start", q), /lost response/);
  const result = await action("/start", q);
  assert.equal(result.status, "running");
  assert.deepEqual(keys, [q.token, q.token]);
});

test("a later refusal cannot rule out an earlier accepted upload", async () => {
  let attempts = 0;
  const deleted = [];
  const action = createApp("example", async (url, opts) => {
    if (opts.method === "DELETE") deleted.push(url);
    if (url.endsWith("/files"))
      return Response.json({ id: "file_" + "p".repeat(24) });
    if (url.endsWith("/quotes")) return Response.json({ cost_usd: "0.10" });
    if (++attempts === 1) throw Error("lost response");
    return new Response(null, { status: 429 });
  });
  const q = await action("/quote", input);
  await assert.rejects(action("/start", q), /lost response/);
  await assert.rejects(
    action("/start", q),
    (error) => error.rejected === false,
  );
  await assert.rejects(action("/discard", q), /active run/);
  assert.deepEqual(deleted, []);
});

test("a connection failure during price confirmation permits discard", async () => {
  const id = "file_" + "p".repeat(24);
  let quotes = 0;
  const action = createApp("example", async (url, opts) => {
    if (opts.method === "DELETE") return Response.json({ id, deleted: true });
    if (url.endsWith("/files")) return Response.json({ id });
    assert.ok(url.endsWith("/quotes"));
    if (++quotes === 2) throw Error("connection lost");
    return Response.json({ cost_usd: "0.10" });
  });
  const q = await action("/quote", input);
  await assert.rejects(
    action("/start", q),
    (error) => error.beforeSubmission === true,
  );
  assert.equal((await action("/discard", q)).ok, true);
});
