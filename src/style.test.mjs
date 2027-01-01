import test from "node:test";
import assert from "node:assert/strict";
import { measure, derive, movement, retained } from "./style.mjs";
const red = [255, 0, 0, 255],
  blue = [0, 0, 255, 255];
const photo = measure([red], 9, 16, 0);
const film = measure([blue, red, blue, red], 16, 9, 6);
test("three samples determine framing, color and pacing", () => {
  assert.throws(() => derive([film, photo], 0));
  const profile = derive([photo, photo, film], 0);
  assert.equal(profile.ratioId, "9:16");
  assert.ok(profile.colorGrade.temperature > 0);
  assert.equal(profile.accent, "#ff0000");
  assert.ok(profile.pace < derive([photo, photo, photo], 0).pace);
  assert.ok(
    derive([photo, film, film], 1).pace > derive([photo, film, film], 2).pace,
  );
});
test("motion spans the clip with increasing timestamps and alternating zoom", () => {
  const profile = derive([photo, photo, film], 2);
  for (const length of [0.1, 1, 30, 3600]) {
    const frames = movement(profile, length, false);
    assert.equal(frames[0].scale, 1);
    assert.ok(frames[1].time > 0);
    assert.equal(frames.at(-1).time, length);
    assert.ok(frames.every((f, i) => !i || f.time > frames[i - 1].time));
    assert.ok(movement(profile, length, true)[0].scale > 1);
  }
});
test("incoming media splits on its own clock without gaps in the resulting timeline", () => {
  assert.deepEqual(
    retained(6, [
      { start: 1, end: 3 },
      { start: 4, end: 5 },
    ]),
    [
      { start: 0, duration: 1 },
      { start: 3, duration: 1 },
      { start: 5, duration: 1 },
    ],
  );
  assert.throws(() =>
    retained(6, [
      { start: 1, end: 3 },
      { start: 2, end: 5 },
    ]),
  );
});
