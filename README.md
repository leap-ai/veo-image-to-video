# Veo 3.1 Lite image-to-video app with the Leap API

Animate a first frame with JavaScript. Track an asynchronous job and recover after a reload.

[Use this template](https://github.com/leap-ai/veo-image-to-video/generate) · [Leap docs](https://www.tryleap.ai/docs/quickstart) · [Get an API key](https://app.tryleap.ai/go/api?utm_source=github&utm_medium=referral&utm_campaign=leap_examples&utm_content=veo-image-to-video_readme)

![Local demo of Veo 3.1 Lite image-to-video app with the Leap API](preview.png)

## Try the local demo

Use Node.js 22.13 or newer. The app has no package dependencies. The demo makes no calls to Leap.

```sh
git clone https://github.com/leap-ai/veo-image-to-video.git
cd veo-image-to-video
npm test
npm start
```

Open [http://127.0.0.1:4312](http://127.0.0.1:4312). Select **Check price**, then **Run demo**. Reload the tab while the job runs. Play the four-second local sample. The demo always uses the same illustration and clip.

## Connect to Leap

1. Stop the local server.
2. [Create a workspace key](https://app.tryleap.ai/go/api?utm_source=github&utm_medium=referral&utm_campaign=leap_examples&utm_content=veo-image-to-video_setup) with `generations:read` and `generations:write`.
3. Copy [`.env.example`](.env.example) to `.env` in this directory.
4. Set `LEAP_API_KEY` in that file. Set `LEAP_LIVE=1` to enable live mode.
5. Run `npm start` again. Reload the page and check for **Live**.

Choose a PNG, JPEG or WebP image up to 4 MB that you can share with Leap.
**Check price** uploads the image to your workspace and requests a free quote. Each new quote uploads a new copy.
Leap keeps the upload even if you skip the run. **Generate** starts a paid run.
Review the dollar amount first. Leap charges only for a successful run.

## How it works

[client.js](client.js) runs in the browser. [leap.js](leap.js) runs on the server and talks to Leap.
[local.js](local.js) limits requests to the local address, checks the browser origin and serves only the demo files.

1. The server sends image bytes to [POST /v1/files](https://www.tryleap.ai/docs/files). It sets the returned ID as `first_frame` in the [Veo input](https://api.tryleap.ai/v1/public/models/google/veo-3.1-lite).
2. It calls [POST /v1/quotes](https://www.tryleap.ai/docs/pricing) for a silent 720p video. The app keeps the quote for five minutes. The price can change.
3. On confirmation the server checks the price again. If it matches, the server calls [POST /v1/generations](https://www.tryleap.ai/docs/generations) with a unique idempotency key.
4. The browser saves an opaque reference in tab storage. It checks the status at the interval the API returns. A retry uses the same key.
5. The player uses a signed URL that expires after 24 hours. Save the clip before that time.

A reload in the same tab can resume the run while the local server stays up. The server keeps run details in memory for up to 24 hours.
A restart clears them. Closing the tab does not cancel a run. Check your runs in Leap before you start again.

## Before you publish your own app

Keep this example on a trusted computer. Anyone with local access can use the server.
Keep the key out of browser code, screenshots, logs and Git.
Add sign-in, per-user access checks, rate limits and a budget before you expose the server to other users.
Store each run and its idempotency key with its owner in a database.

For a 401, check the key on the server. For a 403, check its scopes.
For a 402, check your [plan and credit](https://www.tryleap.ai/docs/pricing).
For a 429, wait before you retry. See [API errors](https://www.tryleap.ai/docs/errors).

The Leap mark identifies the API provider. Replace it with your own branding for your project.

[More Leap examples](https://github.com/leap-ai) · [MIT license](LICENSE)
