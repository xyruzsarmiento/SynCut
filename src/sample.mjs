import { measure } from "./style.mjs";
function wait(media, event) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(fail, 12000);
    function clear() {
      clearTimeout(timer);
      media.onerror = null;
      media["on" + event] = null;
    }
    function fail() {
      clear();
      reject(
        Error(
          "Could not read reference. Try JPG, PNG or a browser-playable MP4.",
        ),
      );
    }
    media.onerror = fail;
    media["on" + event] = () => {
      clear();
      resolve();
    };
  });
}
export async function sample(file, sourceSignal) {
  const video = file.type.startsWith("video/");
  if (!video && !file.type.startsWith("image/"))
    throw Error("Choose photos or videos.");
  const media = video ? document.createElement("video") : new Image();
  const url = URL.createObjectURL(file);
  try {
    media.muted = true;
    const ready = wait(media, video ? "loadeddata" : "load");
    media.src = url;
    await ready;
    const w = media.videoWidth || media.naturalWidth,
      h = media.videoHeight || media.naturalHeight;
    if (!w || !h || (video && !Number.isFinite(media.duration)))
      throw Error("Unsupported reference");
    const canvas = document.createElement("canvas");
    canvas.width = 96;
    canvas.height = Math.round((96 * h) / w);
    canvas.height = Math.min(192, Math.max(32, canvas.height));
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    const seconds = video
      ? sourceSignal
        ? media.duration
        : Math.min(20, media.duration)
      : 0;
    const count = Math.max(1, Math.min(64, Math.ceil(seconds * 2))),
      frames = [];
    let thumb;
    for (let i = 0; i < count; i++) {
      sourceSignal?.throwIfAborted();
      if (i) {
        const sought = wait(media, "seeked");
        media.currentTime = (seconds * i) / count;
        await sought;
      }
      ctx.drawImage(media, 0, 0, canvas.width, canvas.height);
      if (i === Math.floor(count / 2))
        thumb = canvas.toDataURL("image/jpeg", 0.65);
      frames.push(ctx.getImageData(0, 0, canvas.width, canvas.height).data);
    }
    return { ...measure(frames, w, h, seconds), thumb, name: file.name };
  } finally {
    media.removeAttribute("src");
    if (video) media.load();
    URL.revokeObjectURL(url);
  }
}
