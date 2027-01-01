export function pauses(log, duration) {
  const cuts = [];
  let start;
  for (const [, key, num] of log.matchAll(
    /silence_(start|end):\s*(-?[\d.]+)/g,
  )) {
    if (key === "start") start = Number(num);
    else if (Number.isFinite(start)) {
      const end = Number(num);
      if (start > 0.2 && end < duration - 0.2 && end - start >= 0.7)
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

export function cuesAfterCuts(words, cuts, offset, breaks = []) {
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
  return cues;
}
