import test from "node:test";
import assert from "node:assert/strict";
import { pauses, cuesAfterCuts } from "./timing.mjs";
import { review, agents } from "./agents.mjs";
const words = ["Dito", "ah", "tayo", "Tay."].map((word, i) => ({
  word,
  start: i,
  end: i + 0.5,
}));
test("keep head and tail silence, protect speech and leave handles", () => {
  const gaps = pauses(
    "silence_start: 0 silence_end: 1 silence_start: 2 silence_end: 4 silence_start: 5 silence_end: 7",
    7,
  );
  assert.deepEqual(
    gaps.map((c) => [c.start, c.end]),
    [[2.14, 3.86]],
  );
  assert.equal(
    review(words, gaps, { remove: [] }, { breaks: [] }).cuts.length,
    0,
  );
});
test("caption times follow removed speech and clip offset", () => {
  const result = cuesAfterCuts(words, [{ start: 1, end: 1.5 }], 10, [0]);
  assert.deepEqual(
    result.map((c) => [c.text, c.start, c.end]),
    [
      ["Dito", 10, 10.5],
      ["tayo", 11.5, 12],
      ["Tay.", 12.5, 13],
    ],
  );
});
test("mock Groq transcription, two editors, invalid indices, opt-in cuts, cache", async (t) => {
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, opts) => {
    calls.push(url);
    if (url.endsWith("/transcriptions")) return Response.json({ words });
    const role = JSON.parse(opts.body).messages[0].content;
    const data = role.startsWith("Story")
      ? {
          remove: [
            { first: 1, last: 1 },
            { first: -5, last: 100 },
          ],
        }
      : { breaks: [0, 2] };
    return Response.json({
      choices: [{ message: { content: JSON.stringify(data) } }],
    });
  });
  const run = () => agents(Buffer.from("test"), [], "trim", 4);
  const draft = await run();
  assert.equal(draft.cuts.length, 1);
  assert.equal(draft.cuts[0].enabled, false);
  assert.deepEqual(draft.breaks, [0, 2]);
  await run();
  assert.equal(calls.length, 5);
});
