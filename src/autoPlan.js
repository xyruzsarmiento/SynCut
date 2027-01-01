import { createVisualSegment, getAvailableAudioLane } from "./lib/timeline.js";
import { browserProjectFingerprint } from "./lib/browserEditPlan.js";
import { MAX_TIMELINE_DURATION_SECONDS } from "./config/editor.js";
import { movement, modes } from "./style.mjs";
import { currentSource, captionAccent } from "./director.mjs";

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
          "s rhythm. Preserve Taglish, natural pauses and emphasis. " +
          (style.brief || ""),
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

export function signature(editor) {
  const r = editor.getBrowserRuntimeProject();
  return browserProjectFingerprint(
    editor.getProjectSnapshot(),
    editor.rippleEditing,
    r.visualSegments,
    r,
  );
}
export function applyImport(editor, asset, style, plan, replace) {
  const p = editor.getProjectSnapshot(),
    r = editor.getBrowserRuntimeProject();
  if (editor.trackLocks.image)
    throw Error("Visual track locked. File kept in library.");
  const fingerprint = signature(editor);
  if (
    replace &&
    (replace !== fingerprint ||
      currentSource(r, editor.userAssets)?.id !== asset.id)
  )
    throw Error("Timeline changed. Save your style again to retry.");
  const project = { ...p };
  if (replace)
    for (const key of [
      "visualSegments",
      "visualOverlaySegments",
      "audioSegments",
      "captionSegments",
    ])
      project[key] = [];
  const index = project.visualSegments.length;
  const offset = project.visualSegments.reduce((s, c) => s + c.duration, 0);
  const batch = crypto.randomUUID();
  const clips = plan.ranges.map(({ start, duration }, i) => ({
    ...createVisualSegment(duration, asset),
    sourceStart: start,
    sourceDuration: duration,
    generationMetadata: {
      syncut: batch,
      styleName: style.name,
      removed: plan.cuts[i],
    },
    keyframes: movement(style, duration, !!((index + i) % 2)),
    colorGrade: plan.grade,
  }));
  const end = offset + plan.length;
  if (end > MAX_TIMELINE_DURATION_SECONDS)
    throw Error("Timeline full. File kept in library.");
  project.visualSegments = [...project.visualSegments, ...clips];
  if (!index) {
    project.ratioId = style.ratioId;
    project.fitMode = "cover";
  }
  const canUse = (k) =>
    !editor.trackLocks[k] && p.trackVisibility?.[k] !== false;
  const allowCaptions =
    canUse("caption") &&
    (replace || !editor.captionTimeline.some((c) => c.end > offset + 0.001)) &&
    (!project.captionSegments.length || p.captionsEnabled);
  const cues = allowCaptions
    ? plan.cues.map((c) => ({
        ...c,
        id: crypto.randomUUID(),
        syncut: batch,
        start: c.start + offset,
        end: c.end + offset,
        words: c.words.map((w) => ({
          ...w,
          start: w.start + offset,
          end: w.end + offset,
        })),
        audioSegmentId: "",
        styleOverrides: {
          captionSize: Math.max(
            10,
            Math.min(
              style.mode === 2 ? 18 : 16,
              Math.floor(
                (project.ratioId === "9:16" ? 168 : 240) /
                  Math.max(...c.words.map((w) => w.word.length), 1),
              ),
            ),
          ),
          paddingX: 5,
          paddingY: 3,
          backgroundColor: "#070a12",
          backgroundOpacity: style.poster ? 0 : 0.48,
          textColor: "#ffffff",
          textStrokeColor: "#000000",
          textStrokeWidth: 2,
          highlightColor: captionAccent(style.accent),
          highlightWords: "",
        },
      }))
    : [];
  project.captionSegments = [...project.captionSegments, ...cues];
  if (cues.length) project.captionsEnabled = true;
  const layer =
    1 + Math.max(0, ...project.visualOverlaySegments.map((c) => c.layer || 0));
  const overlays = canUse("overlay")
    ? plan.overlays.map((c) => ({
        ...c,
        layer,
        start: c.start + offset,
        syncut: batch,
      }))
    : [];
  const audio = [];
  if (canUse("audio"))
    for (const c of plan.audio) {
      const clip = { ...c, start: c.start + offset, syncut: batch };
      clip.lane = getAvailableAudioLane(
        [...project.audioSegments, ...audio],
        clip,
        p.trackLocks,
        p.trackVisibility,
      );
      if (clip.lane >= 0) audio.push(clip);
    }
  const strip = ({ blob, src, peaks, ...rest }) => rest;
  project.visualOverlaySegments = [
    ...project.visualOverlaySegments,
    ...overlays.map(strip),
  ];
  project.audioSegments = [...project.audioSegments, ...audio.map(strip)];
  const count = (list, unit) =>
    list.length + " " + unit + (list.length === 1 ? "" : "s");
  const result = [
    style.name + " applied",
    count(plan.cuts, "cut"),
    count(cues, "caption"),
    count(overlays, "graphic"),
    count(audio, "sound"),
    !allowCaptions && plan.cues.length ? "Caption track unavailable" : "",
    plan.note,
  ]
    .filter(Boolean)
    .join(" · ");
  editor.applyBrowserReview(
    {
      project,
      mediaOrigins: Object.fromEntries(
        clips.map((c) => [c.id, { kind: "asset", id: asset.id }]),
      ),
      hasChanges: true,
      templateMedia: { visuals: [], overlays, audio },
      captionImpact: {},
      fingerprint,
      focusTime: offset,
      duration: end,
      rows: [{ changed: true, index, start: offset }],
    },
    result,
  );
  return result;
}
