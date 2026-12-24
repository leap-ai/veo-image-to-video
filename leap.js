import { Problem, check } from "./local.js";
import { randomUUID } from "node:crypto";

const model = "google/veo-3.1-lite";
function settings(data) {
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
  return { model, input };
}
export function createApp(key, request = fetch) {
  const jobs = new Map();

  async function api(path, body, headers = {}, method = "POST") {
    const response = await request("https://api.tryleap.ai/v1/" + path, {
      method,
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + key,
        ...headers,
      },
      redirect: "error",
      signal: AbortSignal.timeout(30000),
      body: Buffer.isBuffer(body) ? body : JSON.stringify(body),
    });
    try {
      check(response);
    } catch (error) {
      error.rejected =
        path === "generations" &&
        [400, 401, 402, 403, 422, 429].includes(response.status);
      throw error;
    }
    return {
      ...(await response.json()),
      wait: Math.max(2, Number(response.headers.get("retry-after")) || 3),
    };
  }

  // Only act on the file returned by this job's upload, never a client ID.
  async function removeSource(job) {
    if (!job.file) return true;
    try {
      const reply = await api("files/" + job.file, undefined, {}, "DELETE");
      if (reply.deleted !== true || reply.id !== job.file) return false;
      delete job.file;
      return true;
    } catch {
      return false;
    }
  }
  async function price(payload) {
    if (!key) return "0.00";
    const { cost_usd } = await api("quotes", payload);
    if (typeof cost_usd !== "string" || !/^\d+(\.\d+)?$/.test(cost_usd))
      throw new Problem("Price unavailable. Try again.");
    return cost_usd;
  }
  async function prepare(data) {
    if (jobs.size >= 50)
      throw new Problem("Too many recent quotes. Try again later.");
    const payload = settings(data);
    const token = randomUUID();
    const job = { payload, expires: Date.now() + 300000 };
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
      job.file = upload.id;
      payload.input.first_frame = job.file;
    }
    try {
      job.cost = await price(payload);
    } catch (error) {
      if (!(await removeSource(job)))
        throw new Problem("Quote failed. Check the source file in Leap.");
      throw error;
    }
    jobs.set(token, job);
    job.timer = setTimeout(async () => {
      if (job.sent) return;
      jobs.delete(token);
      await removeSource(job);
    }, 300000);
    job.timer.unref();
    return { token, cost: job.cost };
  }
  async function start(job, token) {
    const firstAttempt = !job.sent;
    if (firstAttempt) {
      try {
        if (Date.now() > job.expires) throw new Problem("The quote expired.");
        if ((await price(job.payload)) !== job.cost)
          throw new Problem(
            "The price changed. Get a new quote before you generate.",
          );
        if (!jobs.has(token))
          throw new Problem("The quote expired before confirmation.");
      } catch (error) {
        const problem =
          error instanceof Problem
            ? error
            : new Problem("Cannot confirm the price.");
        problem.beforeSubmission = true;
        throw problem;
      }
      job.sent = true;
      clearTimeout(job.timer);
      setTimeout(() => jobs.delete(token), 86400000).unref();
    }
    if (key) {
      // Only a refusal on the first attempt rules out an earlier accepted run.
      let run;
      try {
        run = await api("generations", job.payload, {
          "Idempotency-Key": token,
        });
      } catch (error) {
        if (firstAttempt && error.rejected) {
          jobs.delete(token);
          if (!(await removeSource(job)))
            error.message += " Check the source file in Leap.";
        } else {
          error.rejected = false;
        }
        throw error;
      }
      if (!/^gen_[A-Za-z0-9]{24}$/.test(run.id))
        throw new Problem("Unknown run ID. Check your runs in Leap.");
      job.id = run.id;
    }
    job.started = Date.now();
    delete job.payload;
  }

  return async (path, data) => {
    if (path === "/mode") return { live: !!key };
    if (path === "/quote") return prepare(data);
    const job = jobs.get(data.token);
    if (!job)
      throw new Problem(
        "Session expired. Check your runs in Leap before you start again.",
      );
    if (path === "/discard") {
      if (job.sent || job.pending)
        throw new Problem("Check your active run first.");
      jobs.delete(data.token);
      if (!(await removeSource(job)))
        throw new Problem(
          "Could not confirm deletion. Check your files in Leap.",
        );
      clearTimeout(job.timer);
      return { ok: true };
    }
    if (path === "/start" && !job.started) {
      // All retries for this quote use one immutable request and idempotency key.
      job.pending ??= start(job, data.token).finally(() => {
        delete job.pending;
      });
      await job.pending;
    }
    if (!job.started || !["/start", "/status"].includes(path))
      throw new Problem("No run for this quote.");
    if (!key) {
      const elapsed = Date.now() - job.started;
      return {
        status:
          elapsed < 750 ? "queued" : elapsed < 4600 ? "running" : "succeeded",
        url: "/sample.mp4",
        wait: 1,
        cost: "0.00",
      };
    }
    const run = await api("generations/" + job.id, undefined, {}, "GET");
    const url = run.output?.[0]?.url;
    if (["succeeded", "failed", "canceled"].includes(run.status))
      await removeSource(job);
    if (
      run.status === "succeeded" &&
      (!url || new URL(url).protocol !== "https:")
    )
      throw new Problem("Check the result in Leap.");
    return {
      status: run.status,
      id: job.id,
      wait: run.wait,
      url,
      cost: run.usage?.cost_usd,
      sourcePending: !!job.file,
    };
  };
}
