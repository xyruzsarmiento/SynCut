import { createVisualOverlaySegment } from "./lib/visualOverlayTimeline.js";
import { getSoundEffectAssets } from "./lib/soundEffects.js";
import { sample } from "./sample.mjs";
import { direct, verify } from "./director.mjs";

async function graphic(label, style) {
  const canvas = document.createElement("canvas");
  canvas.width = 1200;
  canvas.height = label ? 210 : 260;
  const ctx = canvas.getContext("2d");
  const accent = style.accent;
  if (label) {
    ctx.fillStyle = "#10151eee";
    ctx.beginPath();
    ctx.roundRect(16, 12, 1168, 186, 34);
    ctx.fill();
    ctx.fillStyle = accent;
    ctx.fillRect(45, 54, 12, 102);
    ctx.fillStyle = "#fff";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "bold 94px Arial";
    ctx.fillText(label, 612, 108, 1040);
  } else {
    // Transparent focus brackets animate over a scene without hiding the subject.
    for (const x of [60, 1140]) {
      ctx.save();
      ctx.translate(x, 130);
      ctx.scale(x === 60 ? 1 : -1, 1);
      ctx.strokeStyle = accent;
      ctx.lineWidth = 14;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(105, -105);
      ctx.lineTo(0, -105);
      ctx.lineTo(0, 105);
      ctx.lineTo(105, 105);
      ctx.stroke();
      ctx.restore();
    }
  }
  const blob = await new Promise((resolve) => canvas.toBlob(resolve));
  return { blob, type: "image", width: 1200, height: canvas.height };
}

async function title(text, style, signal) {
  const res = await fetch("/api/title", {
    method: "POST",
    signal,
    headers: {
      "x-syncut": encodeURIComponent(
        JSON.stringify({ brief: text, vertical: false, accent: style.accent }),
      ),
    },
  });
  if (!res.ok) throw Error("Title unavailable");
  return { blob: await res.blob(), type: "video", width: 1280, height: 320 };
}
export async function produce(asset, style, signal, status, speech) {
  status("Style · comparing source frames");
  let source;
  try {
    source = await sample(asset.blob, signal);
  } catch {
    signal.throwIfAborted();
  }
  status(
    asset.type === "image"
      ? "Director · planning photo motion"
      : style.groq
        ? "Director · Groq transcription and story"
        : "Cutting · FFmpeg pauses",
  );
  const data = await speech(asset, style, signal);
  signal.throwIfAborted();
  status("Director · mapping scenes and captions");
  const plan = direct(asset, style, data, source?.scenes);
  plan.grade = { ...style.colorGrade };
  if (source) {
    plan.grade.temperature = Math.round(
      style.colorGrade.temperature -
        Math.max(-16, Math.min(16, source.warmth * 0.32)),
    );
    plan.grade.saturation = Math.round(
      style.colorGrade.saturation -
        Math.max(-20, Math.min(20, (source.chroma - 40) * 0.35)),
    );
  }
  plan.audio = [];
  plan.overlays = [];
  const sounds = style.sound !== false ? getSoundEffectAssets("en") : null;
  for (const [i, beat] of plan.beats.entries()) {
    signal.throwIfAborted();
    let media;
    if (
      !i &&
      beat.label &&
      style.mode === 2 &&
      style.hyper !== false &&
      plan.length >= 2.5
    ) {
      status("Graphics · rendering HyperFrames title");
      try {
        media = await title(beat.label, style, signal);
      } catch {
        signal.throwIfAborted();
        plan.note = "HyperFrames unavailable · used animated text";
      }
    }
    status("Graphics · animating " + (i + 1) + " of " + plan.beats.length);
    media ??= await graphic(beat.label, style);
    const video = media.type === "video",
      duration = Math.min(
        plan.length - beat.time,
        video ? 2.5 : beat.label ? 2 : 0.72,
      );
    const scale = video ? 0.8 : beat.label ? 0.79 : 0.91;
    const y = beat.label ? (video ? -29 : -30) : 0;
    plan.overlays.push(
      createVisualOverlaySegment(
        {
          ...media,
          duration,
          id: crypto.randomUUID(),
          name: beat.label || "Focus pulse",
          generatedBy: "SynCut",
        },
        beat.time,
        {
          muted: true,
          duration,
          baseTransform: { x: 0, y, scale },
          keyframes: [
            { time: 0, scale: scale * 0.72, opacity: 0, y: y + 4 },
            { time: duration * 0.22, scale: scale * 1.04, opacity: 1, y },
            { time: duration * 0.36, scale, opacity: 1, y },
            { time: duration * 0.78, scale, opacity: 1, y },
            { time: duration, scale: scale * 0.95, opacity: 0, y: y - 2 },
          ],
        },
      ),
    );
  }
  status("Sound · placing transition effects");
  if (sounds)
    for (const beat of plan.beats) {
      const s = sounds[beat.label ? 0 : 6],
        duration = Math.min(s.duration, plan.length - beat.time);
      plan.audio.push({
        id: crypto.randomUUID(),
        assetId: s.id,
        name: s.name,
        blob: s.blob,
        peaks: s.peaks,
        start: beat.time,
        duration,
        sourceStart: 0,
        sourceDuration: duration,
        playbackRate: 1,
        volume: 0.14,
        fadeIn: 0,
        fadeOut: 0.03,
        sourceKind: "sound-effect",
      });
    }
  status("QA · checking timeline bounds");
  verify(plan);
  return plan;
}
