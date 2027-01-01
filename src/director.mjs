import { retained } from "./style.mjs";
import { cuesAfterCuts } from "./timing.mjs";

// The replace action is deliberately limited to a single original or its SynCut draft.
export function currentSource(project, assets) {
  const clips = project.visualSegments || [],
    first = clips[0];
  if (!first || project.trackLocks?.image) return;
  const asset = assets.find((a) => a.id === first.assetId);
  if (!asset?.blob || asset.preparing || asset.mediaUnavailable) return;
  const batch = first.generationMetadata?.syncut;
  if (
    !batch &&
    (clips.length !== 1 ||
      first.sourceStart ||
      Math.abs(asset.duration - first.duration) > 0.05 ||
      first.playbackRate !== 1 ||
      first.speedCurve?.enabled ||
      first.reverse ||
      first.audioSeparated)
  )
    return;
  if (
    clips.some(
      (c) => c.assetId !== asset.id || c.generationMetadata?.syncut !== batch,
    )
  )
    return;
  if (
    project.sourceAudioBlob ||
    project.musicBlob ||
    ["musicSegments", "stickerSegments", "effectClips", "timelineMarkers"].some(
      (k) => project[k]?.length,
    )
  )
    return;
  for (const [k, track] of [
    ["captionSegments", "caption"],
    ["visualOverlaySegments", "overlay"],
    ["audioSegments", "audio"],
  ]) {
    if (
      project[k]?.some(
        (c) =>
          !batch ||
          c.syncut !== batch ||
          project.trackLocks?.[track] ||
          project.trackLocks?.[track + "-" + (c.lane || 0)],
      )
    )
      return;
  }
  return asset;
}
export function direct(asset, style, data, scenes = []) {
  const duration = asset.type === "image" ? style.pace : asset.duration;
  const cuts = [];
  for (const cut of data.cuts || []) {
    if (!cut.enabled && !style.trimSpeech) continue;
    if (
      cut.start - (cuts.at(-1)?.end || 0) >= 0.08 &&
      cut.end > cut.start &&
      cut.end <= duration - 0.08
    )
      cuts.push(cut);
  }
  const ranges = retained(duration, cuts);
  const length = ranges.reduce((s, c) => s + c.duration, 0);
  const words = data.words || [];
  const breaks = new Set(data.breaks);
  let line = 0;
  for (const [i, w] of words.entries()) {
    if (line && line + 1 + w.word.length > 16) {
      breaks.add(i - 1);
      line = 0;
    }
    line += w.word.length + 1;
    if (breaks.has(i)) line = 0;
  }
  const cues = cuesAfterCuts(words, cuts, 0, [...breaks], duration);
  const map = (t) =>
    cuts.some((c) => t >= c.start && t < c.end)
      ? -1
      : t - cuts.reduce((n, c) => n + (c.end <= t ? c.end - c.start : 0), 0);
  const beats = [];
  function insert(time, label = "") {
    if (
      !Number.isFinite(time) ||
      time < 0 ||
      time > length - 0.45 ||
      beats.some(
        (b) => Math.abs(b.time - time) < Math.max(2.5, style.pace * 1.6),
      ) ||
      beats.length >= 12
    )
      return;
    beats.push({ time, label });
  }
  if (style.graphics !== false) {
    insert(
      0,
      style.hook?.trim() ||
        data.title ||
        (style.poster ? cues[0]?.text : "") ||
        "",
    );
    for (const item of data.callouts || []) insert(map(item.time), item.text);
    if (style.poster) for (const cue of cues) insert(cue.start, cue.text);
    for (const time of scenes) insert(map(time));
    for (const range of ranges.slice(1)) insert(map(range.start));
    if (style.mode === 2)
      for (let t = style.pace * 3; t < length; t += style.pace * 3) insert(t);
  }
  beats.sort((a, b) => a.time - b.time);
  return { cuts, ranges, length, cues, beats, note: data.note };
}
export function verify(plan) {
  let last = 0;
  for (const c of plan.cues) {
    if (!(
      c.start >= last - 0.001 &&
      c.end > c.start &&
      c.end <= plan.length + 0.001
    ))
      throw Error("Caption timing conflict");
    last = c.end;
  }
  for (const c of [...plan.audio, ...plan.overlays]) {
    if (!(
      c.start >= 0 &&
      c.duration > 0 &&
      c.start + c.duration <= plan.length + 0.001 &&
      c.blob?.size
    ))
      throw Error("Invalid generated media");
  }
  if (!Number.isFinite(plan.length) || plan.length <= 0)
    throw Error("Invalid duration");
}
export function wordRange(segment, time) {
  if (!segment?.syncut || !segment.words?.length || !Number.isFinite(time))
    return segment?.highlightRanges || [];
  const text = segment.words.map((w) => w.word).join(" ");
  if (text !== segment.text) return segment.highlightRanges || [];
  let start = 0;
  for (const w of segment.words) {
    const end = start + w.word.length;
    if (time >= w.start && time < w.end) return [{ start, end }];
    start = end + 1;
  }
  return [];
}

// Lift dark sampled accents toward white so the active word stands out over a dark backing.
export function captionAccent(hex) {
  const rgb = hex
    .slice(1)
    .match(/../g)
    .map((v) => parseInt(v, 16));
  const y = 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
  const lift = y < 165 ? (165 - y) / (255 - y) : 0;
  return (
    "#" +
    rgb
      .map((v) =>
        Math.round(v + (255 - v) * lift)
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")
  );
}
