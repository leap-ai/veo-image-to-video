const $ = (id) => document.getElementById(id);
const form = document.querySelector("form");
const controls = document.querySelector("fieldset");
async function post(path, body = {}) {
  const response = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await response.json();
  if (!response.ok)
    throw Object.assign(Error(data.error || "Use the local server address."), {
      rejected: data.rejected,
      beforeSubmission: data.beforeSubmission,
    });
  return data;
}
const message = (text) => ($("status").textContent = text);
let live, quote, active;
const go = $("go");
const reset = $("reset");
const storage = "leap-last-run";
const hideQuote = () => {
  quote = null;
  go.textContent = "Check price";
};

reset.onclick = async () => {
  if (!active && quote) {
    reset.disabled = true;
    try {
      await post("/discard", quote);
    } catch (error) {
      message(
        error.message + " Check the uploaded file in Leap. Reload to reset.",
      );
      reset.disabled = false;
      return;
    }
    reset.disabled = false;
    reset.hidden = true;
    lock(false);
    go.hidden = false;
    hideQuote();
    message("Check the price again after your changes.");
    return;
  }
  sessionStorage.removeItem(storage);
  location.reload();
};
function lock(value) {
  for (const field of form.querySelectorAll("input,textarea,select"))
    field.disabled = value;
}
async function track() {
  controls.disabled = true;
  try {
    for (let i = 0; i < 240; i++) {
      const result = await post(active.path, { token: active.token });
      active.path = "/status";
      sessionStorage.setItem(storage, JSON.stringify(active));
      const id = result.id ? " · " + result.id : "";
      if (result.status === "succeeded") {
        $("media").src = result.url;
        $("open").href = result.url;
        $("open").hidden = false;
        $("caption").textContent = live
          ? "Result · $" + result.cost
          : "Local sample · $0.00";
        $("still").hidden = true;
        $("media").hidden = false;
        $("steps").textContent = "3 / 3   Complete";
        message(
          (live ? "Complete" : "Demo complete") +
            id +
            (result.sourcePending ? " Check the uploaded file in Leap." : ""),
        );
        reset.hidden = false;
        reset.textContent = "Start over";
        go.hidden = true;
        sessionStorage.removeItem(storage);
        return;
      }
      if (["failed", "canceled"].includes(result.status)) {
        message(
          "Run " +
            result.status +
            ". No charge." +
            id +
            (result.sourcePending ? " Check the uploaded file in Leap." : ""),
        );
        sessionStorage.removeItem(storage);
        go.hidden = true;
        reset.hidden = false;
        return;
      }
      $("steps").textContent =
        result.status === "queued" ? "1 / 3   Queued" : "2 / 3   In progress";
      message(
        (result.status === "queued" ? "Queued" : "In progress") +
          id +
          " · You can reload this tab.",
      );
      await new Promise((resolve) => setTimeout(resolve, result.wait * 1000));
    }
    throw Error("Status checks paused. Resume to check this run.");
  } catch (error) {
    if (error.rejected) {
      message(error.message);
      sessionStorage.removeItem(storage);
      go.hidden = true;
      reset.hidden = false;
      reset.textContent = "Start over";
      return;
    }
    if (error.beforeSubmission) {
      sessionStorage.removeItem(storage);
      quote ??= { token: active.token };
      active = null;
      controls.disabled = false;
      reset.hidden = false;
      reset.textContent = "Discard quote and upload";
      go.hidden = true;
      message(error.message + " No run started.");
      return;
    }
    message(
      error.message +
        " This run may have started. Check your Leap runs before you start another.",
    );
    go.textContent = "Resume this run";
    controls.disabled = false;
    reset.hidden = false;
  }
}
form.onsubmit = async (event) => {
  event.preventDefault();
  if (active) return track();
  controls.disabled = true;
  try {
    if (!quote) {
      message("Check in progress…");
      const prompt = $("prompt").value;
      const input = {
        prompt,
        ratio: $("ratio").value,
        duration: Number($("duration").value),
      };
      if (live) {
        const file = $("frame").files[0];
        if (!file || file.size > 4000000)
          throw Error("Choose an image up to 4 MB.");
        input.type = file.type;
        input.frame = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onerror = () => reject(Error("Cannot read this image."));
          reader.onload = () => resolve(reader.result.split(",")[1]);
          reader.readAsDataURL(file);
        });
      }
      quote = await post("/quote", input);
      lock(true);
      reset.hidden = false;
      reset.textContent = "Discard quote and upload";
      go.textContent = (live ? "Generate" : "Run demo") + " · $" + quote.cost;
      message(
        live
          ? "Review the price. This quote lasts five minutes."
          : "No credit needed. The demo always returns the same sample.",
      );
      controls.disabled = false;
      return;
    }
    reset.hidden = true;
    reset.textContent = "Start over";
    active = { token: quote.token, path: "/start", live };
    sessionStorage.setItem(storage, JSON.stringify(active));
    lock(true);
    message("Request sent…");
    await track();
  } catch (error) {
    message(error.message);
    controls.disabled = false;
  }
};
try {
  live = (await post("/mode")).live;
  $("mode").textContent = live ? "Live" : "Local demo";
  $("notice").textContent = live
    ? "Check price uploads the image to your Leap workspace. Generate uses paid credit. The app requests file deletion on discard or completion."
    : "The demo uses local files. No API key or network call to Leap.";
  $("upload").hidden = !live;
  $("frame").required = live;
  if (live) $("caption").textContent = "Example first frame";
  let preview;
  $("frame").onchange = () => {
    const f = $("frame").files[0];
    if (preview) URL.revokeObjectURL(preview);
    preview =
      f &&
      f.size <= 4000000 &&
      ["image/png", "image/webp", "image/jpeg"].includes(f.type)
        ? URL.createObjectURL(f)
        : null;
    $("still").src = preview || "/frame.svg";
    $("caption").textContent = preview
      ? "Your first frame"
      : "Example first frame";
  };
  controls.disabled = false;
  const last = JSON.parse(sessionStorage.getItem(storage));
  if (last && last.live === live) {
    active = last;
    $("frame").required = false;
    lock(true);
    if (active.path === "/status") await track();
    else {
      go.textContent = "Resume this run";
      reset.hidden = false;
      message("The request may have started. Resume with the same request ID.");
    }
  }
} catch {
  message("Check the local server and reload this page.");
}
