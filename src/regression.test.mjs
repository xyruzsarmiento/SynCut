import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  normalizeWords,
  pauses,
  cuesAfterCuts,
  retimeWords,
} from "./timing.mjs";
import { extractSpeech } from "./media.mjs";

test("include exact threshold without accepting shorter gaps", () => {
  const cuts = pauses(
    "silence_start: 8 silence_end: 8.7 silence_start: 9 silence_end: 9.699",
    11,
  );
  assert.equal(cuts.length, 1);
  assert.equal(cuts[0].start, 8.14);
});
test("resolve conflicting word times and cap final cue at retained clip boundary", () => {
  const words = normalizeWords(
    [
      { word: "Hi.", start: 0.1, end: 1.2 },
      { word: "Tay.", start: 0.8, end: 1.9 },
      { word: "Po.", start: 1.93, end: 2.05 },
    ],
    2,
  );
  assert.equal(words[0].end, words[1].start);
  assert.equal(words.at(-1).end, 2);
  const cues = cuesAfterCuts(words, [], 4, [], 2);
  assert.equal(cues.at(-1).end, 6);
  assert.ok(
    cues.every(
      (c, i) =>
        c.end - c.start >= 0.2 - 1e-9 && (!i || c.start >= cues[i - 1].end),
    ),
  );
  assert.equal(cues.flatMap((c) => c.words).length, 3);
  assert.throws(() => normalizeWords([{ word: "Bad", start: 3, end: 4 }], 2));
});
test("clip word highlights to retained portions and preserve extra fields", () => {
  const result = retimeWords(
    [
      { start: 1, end: 2 },
      { start: 3, end: 4, text: "Tay" },
    ],
    (t) => (t <= 2 ? 1 : t - 1),
    { start: 1, end: 2.8 },
  );
  assert.deepEqual(result, [{ start: 2, end: 2.8, text: "Tay" }]);
});

test("FFmpeg strips source tags, validates selection and preserves a short audio tail", async (t) => {
  const cwd = mkdtempSync(join(tmpdir(), "syncut-check-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const run = (bin, args) =>
    execFileSync(bin, ["-v", "error", ...args], { cwd, encoding: "utf8" });
  run("ffmpeg", [
    "-f",
    "lavfi",
    "-i",
    "color=s=64x64:d=5",
    "-f",
    "lavfi",
    "-i",
    "sine=d=1",
    "-af",
    "apad=whole_dur=3",
    "-c:v",
    "mpeg4",
    "-c:a",
    "aac",
    "-metadata",
    "title=private-title",
    "-metadata",
    "artist=private-artist",
    "-metadata",
    "comment=private-comment",
    "-metadata",
    "location=+12.345+123.456/",
    "-f",
    "mp4",
    "video",
  ]);
  const tags = (file) =>
    run("ffprobe", [
      "-show_entries",
      "format_tags:stream_tags",
      "-of",
      "json",
      file,
    ]);
  assert.match(tags("video"), /location/);
  for (const [start, duration] of [
    [6, 1],
    [0, 300],
    [4, 2],
  ]) {
    await assert.rejects(extractSpeech(cwd, start, duration), { status: 400 });
  }
  const { cuts, seconds } = await extractSpeech(cwd, 0, 5);
  assert.ok(Math.abs(seconds - 3) < 0.05);
  assert.deepEqual(cuts, []);
  assert.doesNotMatch(tags("speech.flac"), /location|private-|12\.345/);
});

test(
  "patched editor retimes word highlights with original captions and reports deletion",
  {
    skip:
      !existsSync(".studio/src/lib/silenceRemoval.js") &&
      "Run npm run build for editor integration",
  },
  async () => {
    const { buildSilenceRemovalReview } =
      await import("../.studio/src/lib/silenceRemoval.js");
    const clip = { id: "v", type: "video", duration: 5, sourceDuration: 5 };
    const project = {
      visualSegments: [clip],
      audioSegments: [],
      musicSegments: [],
      visualOverlaySegments: [],
      stickerSegments: [],
      trackLocks: {},
      captionSegments: [
        { id: "a", text: "Title", start: 1.2, end: 1.8 },
        {
          id: "b",
          text: "Voice",
          start: 3,
          end: 4,
          words: [{ word: "Voice", start: 3, end: 4 }],
        },
      ],
    };
    const out = buildSilenceRemovalReview(
      project,
      project,
      "v",
      [{ start: 1, end: 2, enabled: true }],
      false,
      { syncCaptions: true },
    );
    assert.equal(out.captionImpact.removed, 1);
    assert.deepEqual(out.project.captionSegments[0].words, [
      { word: "Voice", start: 2, end: 3 },
    ]);
    assert.equal(project.captionSegments[1].words[0].start, 3);
  },
);
