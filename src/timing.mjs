export function pauses(log, duration) {
  const cuts = [];
  let start;
  for (const [, key, num] of log.matchAll(
    /silence_(start|end):\s*(-?[\d.]+)/g,
  )) {
    if (key === "start") start = Number(num);
    else if (Number.isFinite(start)) {
      const end = Number(num);
      if (start > 0.2 && end < duration - 0.2 && end - start >= 0.7 - 1e-6)
        cuts.push({
          start: start + 0.14,
          end: end - 0.14,
          reason: "Quiet gap",
          enabled: true,
        });
      start = undefined;
    }
  }
  return cuts;
}

export function cuesAfterCuts(
  words,
  cuts,
  offset,
  breaks = [],
  duration = Infinity,
) {
  const cues = [];
  const boundaries = new Set(breaks);
  let group = [];
  function flush() {
    if (!group.length) return;
    cues.push({
      start: group[0].start,
      end: group.at(-1).end,
      text: group.map((w) => w.word).join(" "),
      words: group,
    });
    group = [];
  }
  words.forEach((w, i) => {
    if (cuts.some((c) => c.start < w.end && c.end > w.start)) return;
    const shift =
      offset -
      cuts.reduce((n, c) => n + (c.end <= w.start ? c.end - c.start : 0), 0);
    const start = w.start + shift,
      end = w.end + shift;
    if (
      group.length &&
      (start - group.at(-1).end > 0.42 ||
        group.length >= 6 ||
        group.map((x) => x.word).join(" ").length + w.word.length > 34 ||
        end - group[0].start > 3)
    )
      flush();
    group.push({ word: w.word, text: w.word, start, end });
    if (boundaries.has(i) || /[.!?]$/.test(w.word)) flush();
  });
  flush();
  // Timeline Studio rejects cues shorter than 200 ms. Use available
  // headroom, then merge dense neighbors without shifting word timestamps.
  const limit =
    offset + duration - cuts.reduce((total, c) => total + c.end - c.start, 0);
  for (let i = 0; i < cues.length; i++) {
    const cue = cues[i];
    if (cue.end - cue.start >= 0.2 - 1e-9) continue;
    const left = cues[i - 1]?.end ?? offset;
    const right = cues[i + 1]?.start ?? limit;
    if (right - left >= 0.2 - 1e-9) {
      cue.end = Math.min(right, cue.start + 0.2);
      cue.start = Math.max(left, cue.end - 0.2);
    } else if (cues.length > 1) {
      const j = i > 0 ? i - 1 : i;
      const [a, b] = cues.splice(j, 2);
      cues.splice(j, 0, {
        start: a.start,
        end: b.end,
        text: a.text + " " + b.text,
        words: [...a.words, ...b.words],
      });
      i = j - 1;
    } else return [];
  }
  return cues;
}

// Resolve overlapping neighbors at a shared boundary before assigning word IDs.
// Reject impossible sequences rather than silently dropping spoken words.
export function normalizeWords(raw, duration) {
  const words = [];
  for (const row of raw ?? []) {
    if (typeof row?.word !== "string" || !row.word.trim()) continue;
    if (!Number.isFinite(row.start) || !Number.isFinite(row.end))
      throw Error("Invalid proposal");
    const word = {
      word: row.word.trim(),
      start: Math.max(0, row.start),
      end: Math.min(duration, row.end),
    };
    const prev = words.at(-1);
    if (
      word.end <= word.start ||
      (prev && (word.start < prev.start || word.end <= prev.end))
    )
      throw Error("Invalid proposal");
    if (prev && word.start < prev.end) {
      const seam = (prev.end + word.start) / 2;
      prev.end = seam;
      word.start = seam;
    }
    words.push(word);
  }
  return words;
}

export function retimeWords(words, clock, range) {
  return words.flatMap((word) => {
    const start = Math.max(range.start, clock(word.start));
    const end = Math.min(range.end, clock(word.end));
    return end - start > 1e-6 ? [{ ...word, start, end }] : [];
  });
}
