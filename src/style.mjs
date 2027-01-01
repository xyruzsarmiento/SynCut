const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
export const modes = ["Talking head", "Storytelling", "Motion graphics"];
export function measure(frames, width, height, seconds) {
  let warmth = 0,
    chroma = 0,
    change = 0,
    jumps = 0;
  const scenes = [];
  const bins = new Map();
  for (const [i, f] of frames.entries()) {
    let delta = 0;
    for (let j = 0; j < f.length; j += 4) {
      const r = f[j],
        g = f[j + 1],
        b = f[j + 2],
        span = Math.max(r, g, b) - Math.min(r, g, b);
      warmth += r - b;
      chroma += span;
      if (span > 70 && Math.max(r, g, b) > 145) {
        const hex = [r, g, b]
          .map((v) =>
            Math.min(255, 32 * Math.round(v / 32))
              .toString(16)
              .padStart(2, "0"),
          )
          .join("");
        bins.set(hex, (bins.get(hex) || 0) + span);
      }
      if (i)
        for (let k = j; k < j + 3; k++)
          delta += Math.abs(f[k] - frames[i - 1][k]);
    }
    delta /= f.length * 0.75;
    change += delta;
    if (delta > 45) {
      jumps++;
      scenes.push((seconds * i) / frames.length);
    }
  }
  const pixels = (frames.length * frames[0].length) / 4;
  return {
    scenes,
    ratio: width / height,
    warmth: warmth / pixels,
    chroma: chroma / pixels,
    accent: [...bins].sort((a, b) => b[1] - a[1])[0]?.[0],
    motion: change / Math.max(1, frames.length - 1),
    beat: seconds ? clamp(seconds / (jumps + 1), 1.2, 6) : null,
  };
}
export function derive(refs, mode) {
  if (refs.length !== 3) throw Error("Add three references");
  const avg = (k) => refs.reduce((sum, r) => sum + r[k], 0) / 3;
  const ratio = refs.map((r) => r.ratio).sort((a, b) => a - b)[1];
  const ratios = { "16:9": 16 / 9, "9:16": 9 / 16, "4:5": 0.8, "1:1": 1 };
  const distance = (k) => Math.abs(Math.log(ratios[k] / ratio));
  const videos = refs.filter((r) => r.beat);
  const beat = videos.length
    ? videos.reduce((n, r) => n + r.beat, 0) / videos.length
    : 3.5;
  const pace =
    Math.round(clamp(beat * [0.85, 1.15, 0.6][mode], 1.2, 6) * 10) / 10;
  const accent = [...refs]
    .sort((a, b) => b.chroma - a.chroma)
    .find((r) => r.accent)?.accent;
  return {
    mode,
    pace,
    accent: "#" + (accent || "ffe066"),
    zoom: [0.07, 0.045, 0.14][mode] + Math.min(0.09, avg("motion") / 400),
    ratioId: Object.keys(ratios).sort((a, b) => distance(a) - distance(b))[0],
    colorGrade: {
      temperature: Math.round(clamp(avg("warmth") * 0.4, -25, 25)),
      saturation: Math.round(clamp((avg("chroma") - 40) * 0.5, -35, 35)),
    },
  };
}
export function movement(style, duration, reverse) {
  const steps = clamp(Math.round(duration / style.pace), 1, 240);
  const frames = [];
  for (let i = 0; i <= steps; i++) {
    const time = (i * duration) / steps,
      scale = 1 + ((i + Number(reverse)) % 2) * style.zoom;
    if (i && style.mode !== 1 && duration / steps > 0.4)
      frames.push({
        time: time - Math.min(0.24, (duration / steps) * 0.25),
        scale: frames.at(-1).scale,
      });
    frames.push({ time, scale });
  }
  return frames;
}
export function retained(duration, cuts) {
  const ranges = [];
  let start = 0;
  for (const c of cuts) {
    if (!(
      c.start - start >= 0.05 &&
      c.end > c.start &&
      c.end <= duration - 0.05
    ))
      throw Error("Invalid cut");
    ranges.push({ start, duration: c.start - start });
    start = c.end;
  }
  return [...ranges, { start, duration: duration - start }];
}

export const presets = [...modes, "Poster words"].map((name, i) => ({
  id: "preset-" + i,
  name,
  mode: Math.min(i, 2),
  poster: i === 3,
  refs: [],
  accent: ["#ffe052", "#ffc394", "#5fffd1", "#ff2721"][i],
  pace: [3, 4.2, 2.1, 3.1][i],
  zoom: [0.08, 0.055, 0.18, 0.14][i],
  ratioId: "9:16",
  colorGrade: {
    temperature: [0, 8, -3, -6][i],
    saturation: [6, 2, 12, -20][i],
  },
}));
