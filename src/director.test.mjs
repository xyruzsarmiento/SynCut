import test from "node:test";
import assert from "node:assert/strict";
import { currentSource, direct, wordRange, verify } from "./director.mjs";
import { review } from "./agents.mjs";
const asset = { type: "video", id: "a", duration: 12, blob: new Blob(["x"]) };
const clip = { assetId: "a", duration: 12, playbackRate: 1 };
test("rebuild a single source or its own batch, protect mixed and locked edits", () => {
  const p = { visualSegments: [clip] };
  assert.equal(currentSource(p, [asset]), asset);
  assert.equal(
    currentSource({ ...p, visualSegments: [clip, clip] }, [asset]),
    undefined,
  );
  assert.equal(
    currentSource({ ...p, visualSegments: [{ ...clip, sourceStart: 1 }] }, [
      asset,
    ]),
    undefined,
  );
  const piece = { ...clip, duration: 4, generationMetadata: { syncut: "x" } };
  const draft = {
    visualSegments: [piece, piece],
    audioSegments: [{ syncut: "x", lane: 1 }],
  };
  assert.equal(currentSource(draft, [asset]), asset);
  assert.equal(
    currentSource({ ...draft, trackLocks: { "audio-1": true } }, [asset]),
    undefined,
  );
  assert.equal(
    currentSource({ ...draft, captionSegments: [{}] }, [asset]),
    undefined,
  );
});
test("callouts use only spoken words and follow the cut clock", () => {
  const words = [
    { word: "Hello", start: 0, end: 0.4 },
    { word: "um", start: 2, end: 2.5 },
    { word: "Kumusta", start: 8, end: 8.4 },
    { word: "ka", start: 8.4, end: 8.7 },
  ];
  const data = review(
    words,
    [{ start: 3, end: 4, enabled: true }],
    {
      remove: [{ first: 1, last: 1 }],
      callouts: [
        { first: 2, last: 3 },
        { first: -1, last: 8 },
      ],
    },
    { breaks: [] },
  );
  const style = { mode: 2, pace: 2 };
  assert.equal(direct(asset, style, data).length, 11);
  const plan = direct(asset, { ...style, trimSpeech: true }, data);
  assert.equal(plan.length, 10.5);
  assert.deepEqual(
    plan.beats.find((b) => b.label),
    { time: 6.5, label: "Kumusta ka" },
  );
  const c = { ...plan.cues.at(-1), syncut: "x" };
  assert.deepEqual(wordRange(c, 7), [{ start: 8, end: 10 }]);
  assert.deepEqual(wordRange({ ...c, text: "Edited" }, 7), []);
  verify({ ...plan, audio: [], overlays: [] });
  assert.throws(() =>
    verify({
      ...plan,
      audio: [{ start: 10, duration: 2, blob: asset.blob }],
      overlays: [],
    }),
  );
});
test("photos and silent sources produce bounded local graphics without cloud data", () => {
  const style = { mode: 2, pace: 2 };
  assert.deepEqual(direct({ ...asset, type: "image" }, style, {}).beats, [
    { time: 0, label: "" },
  ]);
  assert.equal(
    direct(asset, { ...style, graphics: false }, {}).beats.length,
    0,
  );
  assert.equal(direct(asset, style, {}, [4, 4.1]).beats[1].time, 4);
});
test("dark reference colors are lifted and bright accents retained", async () => {
  const { captionAccent } = await import("./director.mjs");
  assert.equal(captionAccent("#ffff00"), "#ffff00");
  assert.ok(parseInt(captionAccent("#0000ff").slice(1, 3), 16) > 140);
});

test("local preset uses an opening hook without a transcript and respects graphics off", () => {
  const style = { mode: 2, pace: 2, hook: "  for I am DOOM  ", poster: true };
  assert.equal(direct(asset, style, {}).beats[0].label, "for I am DOOM");
  assert.equal(
    direct(asset, { ...style, graphics: false }, {}).beats.length,
    0,
  );
});
test("poster phrases use the edited speech clock", () => {
  const style = { mode: 2, pace: 2, poster: true };
  const words = [
    { start: 0, end: 0.8, word: "Hello" },
    { start: 7, end: 7.8, word: "World" },
  ];
  const plan = direct(asset, style, {
    words,
    cuts: [{ start: 1, end: 3, enabled: true }],
  });
  assert.deepEqual(plan.beats.slice(0, 2), [
    { time: 0, label: "Hello" },
    { time: 5, label: "World" },
  ]);
});
