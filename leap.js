import { Problem, check } from "./local.js";
import { randomUUID } from "node:crypto";

const model = "google/veo-3.1-lite";
export function createApp(key, request = fetch) {
  const jobs = new Map();
  async function api(path, body, headers = {}) {
    const response = await request("https://api.tryleap.ai/v1/" + path, {
      method: body ? "POST" : "GET",
      redirect: "error",
      signal: AbortSignal.timeout(30000),
      headers: {
        Authorization: "Bearer " + key,
        "Content-Type": "application/json",
        ...headers,
      },
      body: Buffer.isBuffer(body) ? body : JSON.stringify(body),
    });
    check(response);
    return {
      ...(await response.json()),
      wait: Math.max(2, Number(response.headers.get("retry-after")) || 3),
    };
  }

  async function quote(payload) {
    const cost = key ? (await api("quotes", payload)).cost_usd : "0.00";
    if (typeof cost !== "string" || !/^\d+(\.\d+)?$/.test(cost))
      throw new Problem("Price unavailable.");
    return cost;
  }

  return async (path, data) => {
    if (path === "/mode") return { live: !!key };
    if (path === "/quote") {
      for (const [id, job] of jobs)
        if (Date.now() > job.expires) jobs.delete(id);
      if (jobs.size >= 100)
        throw new Problem("Too many recent quotes. Try again later.");
      if (
        typeof data.prompt !== "string" ||
        !data.prompt.trim() ||
        data.prompt.length > 4000
      )
        throw new Problem("Enter a prompt of up to 4000 characters.");
      const prompt = data.prompt.trim();
      if (
        ![4, 6, 8].includes(data.duration) ||
        !["16:9", "9:16"].includes(data.ratio)
      )
        throw new Problem("Check the length and shape.");
      const input = {
        prompt,
        duration: data.duration,
        aspect_ratio: data.ratio,
        resolution: "720p",
        audio: false,
      };
      if (key) {
        if (
          typeof data.frame !== "string" ||
          !["image/jpeg", "image/png", "image/webp"].includes(data.type)
        )
          throw new Problem("Choose a PNG, JPEG or WebP file.");
        const file = Buffer.from(data.frame, "base64");
        if (!file.length || file.length > 4000000)
          throw new Problem("Choose an image up to 4 MB.");
        const upload = await api("files", file, { "Content-Type": data.type });
        if (!/^file_[a-zA-Z0-9]{24}$/.test(upload.id))
          throw new Problem("Check the uploaded file in Leap.");
        input.first_frame = upload.id;
      }
      const payload = { model, input };
      const cost = await quote(payload);
      const token = randomUUID();
      jobs.set(token, { payload, cost, expires: Date.now() + 300000 });
      return { token, cost };
    }
    const job = jobs.get(data.token);
    if (!job || Date.now() > job.expires)
      throw new Problem(
        "This session expired. Check your runs in Leap before you start again.",
      );
    if (path === "/start" && !job.started) {
      // Reuse this quote's UUID for every retry, including a lost response.
      if ((await quote(job.payload)) !== job.cost)
        throw new Problem("The price changed. Get a new quote.");
      if (key) {
        const result = await api("generations", job.payload, {
          "Idempotency-Key": data.token,
        });
        if (!/^gen_[a-zA-Z0-9]{24}$/.test(result.id))
          throw new Problem("Unknown run ID. Check your runs in Leap.");
        job.id = result.id;
      }
      job.started = Date.now();
      job.expires = job.started + 86400000;
      delete job.payload;
    }
    if (!job.started || !["/start", "/status"].includes(path))
      throw new Problem("No run for this quote.");
    if (!key) {
      const ms = Date.now() - job.started;
      return {
        status: ms < 900 ? "queued" : ms < 4600 ? "running" : "succeeded",
        url: ms >= 4600 ? "/sample.mp4" : null,
        wait: 1,
        cost: "0.00",
      };
    }
    const result = await api("generations/" + job.id);
    const url = result.output?.[0]?.url;
    if (
      result.status === "succeeded" &&
      (!url || new URL(url).protocol !== "https:")
    )
      throw new Problem("No output link. Check your runs in Leap.");
    return {
      id: job.id,
      status: result.status,
      url,
      wait: result.wait,
      cost: result.usage?.cost_usd,
    };
  };
}
