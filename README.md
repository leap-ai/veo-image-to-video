<picture>
  <source media="(max-width: 600px) and (prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/leap-ai/veo-image-to-video/main/artwork/mobile-dark.webp">
  <source media="(max-width: 600px)" srcset="https://raw.githubusercontent.com/leap-ai/veo-image-to-video/main/artwork/mobile.webp">
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/leap-ai/veo-image-to-video/main/artwork/desktop-dark.webp">
  <img src="https://raw.githubusercontent.com/leap-ai/veo-image-to-video/main/artwork/desktop.webp" width="100%" alt="Image to video. A still of a giant jellyfish floating over a desert town, from the Veo 3.1 Lite gallery.">
</picture>

# Veo 3.1 Lite image to video with Node.js

Animate a first frame, track progress and resume the same run after a reload. [Make your own](#connect-to-leap).

[Use this template](https://github.com/leap-ai/veo-image-to-video/generate) · [Photo to video guide](https://www.tryleap.ai/docs/examples/photo-to-video?utm_source=github&utm_medium=referral&utm_campaign=leap_examples&utm_content=veo-image-to-video_docs) · [Veo 3.1 Lite videos](https://www.tryleap.ai/models/google/veo-3.1-lite?utm_source=github&utm_medium=referral&utm_campaign=leap_examples&utm_content=veo-image-to-video_product) · [Get an API key](https://app.tryleap.ai/go/api?utm_source=github&utm_medium=referral&utm_campaign=leap_examples&utm_content=veo-image-to-video_readme)

**Try the sample without an API key.** The app plays a saved four-second clip. The demo runs on Node.js 22.13 or later with no packages to install.

[Connect a server key](#connect-to-leap) to use your own input. Check the price for free. A successful run uses paid credit.

```sh
git clone https://github.com/leap-ai/veo-image-to-video.git
cd veo-image-to-video && npm start
```

Open [http://127.0.0.1:4312](http://127.0.0.1:4312). Select **Check price**, then **Run demo**. Reload the tab while the job runs. Play the [four-second local sample](sample.mp4). The demo always uses the same illustration and clip.

## Clips made with Veo 3.1 Lite

[![Three Veo clips show a desert jellyfish, a subway passenger and a living room in a forest.](artwork/gallery.webp)](https://www.tryleap.ai/models/google/veo-3.1-lite?utm_source=github&utm_medium=referral&utm_campaign=leap_examples&utm_content=veo-image-to-video_gallery)

[Watch the clips on Leap](https://www.tryleap.ai/models/google/veo-3.1-lite?utm_source=github&utm_medium=referral&utm_campaign=leap_examples&utm_content=veo-image-to-video_gallery). These are examples from the public catalog. Your results will vary.

Use a landscape still you have permission to share. For a floating subject like the one in the gallery, try **Slow push in. The jellyfish drifts gently above the rooftops. Keep the horizon still.** Choose **4 seconds** and **16:9**.

<details>
<summary>See the local demo and run its tests</summary>

![Veo first frame with duration, shape and progress controls](preview.png)

Run `npm test` to check success and error cases offline.

</details>

## Turn a still into a four-second shot

Start with a landscape photo. Describe the motion instead of repeating the scene. For a vertical clip, change the shape to `9:16` and choose a portrait first frame.

This is the body for `POST /v1/quotes`. Replace `file_FROM_UPLOAD` with the ID from [POST /v1/files](https://www.tryleap.ai/docs/files?utm_source=github&utm_medium=referral&utm_campaign=leap_examples&utm_content=veo-image-to-video_docs).

```json
{
  "model": "google/veo-3.1-lite",
  "input": {
    "prompt": "Slow push in. The steam drifts left. Keep the cup still.",
    "duration": 4,
    "aspect_ratio": "16:9",
    "resolution": "720p",
    "audio": false,
    "first_frame": "file_FROM_UPLOAD"
  }
}
```

Check the current `duration` options from your terminal with Node.js. This reads the public schema without a key. It sends no prompt or file and starts no run.

```sh
node --input-type=module <<'JS'
const response = await fetch("https://api.tryleap.ai/v1/public/models/google/veo-3.1-lite")
if (!response.ok) throw Error("Model lookup failed " + response.status)
const model = await response.json()
console.log(model.id, model.status, model.input_schema.properties.duration)
JS
```

## Connect to Leap

1. Stop the local server.
2. [Create a workspace key](https://app.tryleap.ai/go/api?utm_source=github&utm_medium=referral&utm_campaign=leap_examples&utm_content=veo-image-to-video_setup) with `generations:read` and `generations:write`.
3. Copy [`.env.example`](.env.example) to `.env` in this directory.
4. Set `LEAP_API_KEY` in that file. Set `LEAP_LIVE=1` to enable live mode.
5. Run `npm start` again. Reload the page and check for **Live**.

Choose a PNG, JPEG or WebP image up to 4 MB that you can share with Leap.
**Check price** uploads the image to your workspace and requests a free quote. Each new quote uploads a new copy.
**Generate** starts a paid run.
Review the dollar amount first. Leap charges only for a successful run.

The server requests [source deletion](https://www.tryleap.ai/docs/files?utm_source=github&utm_medium=referral&utm_campaign=leap_examples&utm_content=veo-image-to-video_docs) on discard, quote failure, expiry of an unused quote, a clear refusal on the first submission or a final job status. A disconnect or server restart can leave the upload in Leap. Check your workspace if you lose the connection. Results stay in Leap.

## How it works

[client.js](client.js) runs in the browser. [leap.js](leap.js) runs on the server and talks to Leap.
[local.js](local.js) limits requests to the local address, checks the browser origin and serves only the demo files.

1. The server sends image bytes to [POST /v1/files](https://www.tryleap.ai/docs/files?utm_source=github&utm_medium=referral&utm_campaign=leap_examples&utm_content=veo-image-to-video_docs). It sets the returned ID as `first_frame` in the [Veo input](https://api.tryleap.ai/v1/public/models/google/veo-3.1-lite).
2. It calls [POST /v1/quotes](https://www.tryleap.ai/docs/pricing?utm_source=github&utm_medium=referral&utm_campaign=leap_examples&utm_content=veo-image-to-video_docs) for a silent 720p video. The app keeps the quote for five minutes. The price can change.
3. On confirmation the server checks the price again. If it matches, the server calls [POST /v1/generations](https://www.tryleap.ai/docs/generations?utm_source=github&utm_medium=referral&utm_campaign=leap_examples&utm_content=veo-image-to-video_docs) with a unique idempotency key.
4. The browser saves an opaque reference in tab storage. It checks the status at the interval the API returns. A retry uses the same key.
5. The player uses a signed URL that expires after 24 hours. Save the clip before that time.

A reload in the same tab can resume the run while the local server stays up. The server keeps run details in memory for up to 24 hours.
A restart clears them. Closing the tab does not cancel a run. Check your runs in Leap before you start again.

If the first submission times out, check your runs in Leap. **Resume this run** sends the same request and key if the server still needs a run ID. If Leap never received the original request, this can start a paid run at the current price.

## Before you publish your own app

Keep this example on a trusted computer. Anyone with local access can use the server.
Keep the key out of browser code, screenshots, logs and Git.
Add sign-in, per-user access checks, rate limits and a budget before you expose the server to other users.
Store each run and its idempotency key with its owner in a database.

For a 401, check the key on the server. For a 403, check its scopes.
For a 402, check your [plan and credit](https://www.tryleap.ai/docs/pricing?utm_source=github&utm_medium=referral&utm_campaign=leap_examples&utm_content=veo-image-to-video_docs).
For a 429, wait before you retry. See [API errors](https://www.tryleap.ai/docs/errors?utm_source=github&utm_medium=referral&utm_campaign=leap_examples&utm_content=veo-image-to-video_docs).

The MIT license covers the code. Replace the Leap branding and artwork when you publish your own app.

[More Leap examples](https://github.com/leap-ai) · [MIT license](LICENSE)

[Video generation API](https://www.tryleap.ai/developers/video-generation-api) · [All eight GitHub examples](https://www.tryleap.ai/docs/examples/github?utm_source=github&utm_medium=referral&utm_campaign=leap_examples&utm_content=veo-image-to-video_examples) · [Leap API and MCP](https://www.tryleap.ai/developers?utm_source=github&utm_medium=referral&utm_campaign=leap_examples&utm_content=veo-image-to-video_developers)
