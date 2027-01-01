import { createVisualSegment } from "./lib/timeline.js";
import { browserProjectFingerprint } from "./lib/browserEditPlan.js";
import { MAX_TIMELINE_DURATION_SECONDS } from "./config/editor.js";
import { movement, retained, modes } from "./style.mjs";
import { cuesAfterCuts } from "./timing.mjs";

export async function speech(asset, style, signal) {
  if (asset.type !== "video") return {};
  if (asset.duration > 300 || asset.blob.size > 1024 ** 3)
    return { note: "Visuals only · over the speech limit" };
  for (const engine of style.groq ? ["groq", "local"] : ["local"]) {
    try {
      const options = {
        start: 0,
        duration: asset.duration,
        brief:
          modes[style.mode] +
          ", " +
          style.pace +
          "s rhythm. Preserve Taglish, natural pauses and emphasis.",
      };
      const res = await fetch("/api/" + engine, {
        method: "POST",
        body: asset.blob,
        signal,
        headers: { "x-syncut": encodeURIComponent(JSON.stringify(options)) },
      });
      const data = await res.json();
      if (res.ok)
        return {
          ...data,
          note:
            style.groq && engine === "local"
              ? "Local cuts only · Groq unavailable"
              : "",
        };
      if (String(data).includes("no audio"))
        return { note: "Visuals only · silent video" };
    } catch (e) {
      if (signal.aborted) throw e;
    }
  }
  return { note: "Visuals only · speech analysis unavailable" };
}

// Only split the incoming asset. Existing tracks and their time offsets stay intact.
export function applyImport(editor, asset, style, data) {
  const p = editor.getProjectSnapshot(),
    r = editor.getBrowserRuntimeProject();
  if (editor.trackLocks.image)
    throw Error("Visual track locked. File kept in library.");
  const offset = r.visualSegments.reduce((s, c) => s + c.duration, 0);
  const duration = asset.type === "image" ? style.pace : asset.duration;
  let cuts = (data.cuts || []).filter((c) => c.enabled);
  let ranges;
  try {
    ranges = retained(duration, cuts);
  } catch {
    cuts = [];
    ranges = retained(duration, []);
    data.note = "Kept audio · cuts too close together";
  }
  const clips = ranges.map(({ start, duration }, i) => ({
    ...createVisualSegment(duration, asset),
    sourceStart: start,
    sourceDuration: duration,
    keyframes: movement(style, duration, !!((r.visualSegments.length + i) % 2)),
    colorGrade: style.colorGrade,
  }));
  const end = offset + clips.reduce((s, c) => s + c.duration, 0);
  if (end > MAX_TIMELINE_DURATION_SECONDS)
    throw Error("Timeline full. File kept in library.");
  const project = { ...p, visualSegments: [...p.visualSegments, ...clips] };
  if (!r.visualSegments.length) {
    project.ratioId = style.ratioId;
    project.fitMode = "cover";
  }
  if (data.words?.length) {
    if (
      editor.trackLocks.caption ||
      editor.captionTimeline.some((c) => c.end > offset + 0.001) ||
      (p.captionSegments.length && !p.captionsEnabled)
    )
      data.note = "Kept existing caption track";
    else {
      const cues = cuesAfterCuts(
        data.words,
        cuts,
        offset,
        data.breaks,
        duration,
      );
      project.captionSegments = [
        ...p.captionSegments,
        ...cues.map((c) => ({
          ...c,
          id: crypto.randomUUID(),
          audioSegmentId: "",
          styleOverrides: {
            captionSize: style.mode === 2 ? 22 : 17,
            textColor: "#ffffff",
            textStrokeColor: "#000000",
            textStrokeWidth: 2,
            highlightColor: style.accent,
            highlightWords: c.words.at(-1)?.word || "",
          },
        })),
      ];
      project.captionsEnabled = true;
    }
  }
  editor.applyBrowserReview(
    {
      project,
      mediaOrigins: Object.fromEntries(
        clips.map((c) => [c.id, { kind: "asset", id: asset.id }]),
      ),
      hasChanges: true,
      fingerprint: browserProjectFingerprint(
        p,
        editor.rippleEditing,
        r.visualSegments,
        r,
      ),
      focusTime: offset,
      duration: end,
      rows: [{ changed: true, index: r.visualSegments.length, start: offset }],
    },
    [
      style.name + " applied",
      cuts.length ? cuts.length + " cuts" : "",
      data.note,
    ]
      .filter(Boolean)
      .join(" · "),
  );
}
