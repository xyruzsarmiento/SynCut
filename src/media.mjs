import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { pauses } from "./timing.mjs";

const run = promisify(execFile);
export class MediaError extends Error {
  constructor(message, status = 422) {
    super(message);
    this.status = status;
  }
}

async function probe(file, options) {
  const { stdout } = await run(
    "ffprobe",
    [
      "-v",
      "error",
      "-protocol_whitelist",
      "file,pipe",
      "-show_entries",
      "stream=codec_type,duration:format=duration",
      "-of",
      "json",
      file,
    ],
    options,
  );
  return JSON.parse(stdout);
}

export async function extractSpeech(cwd, start, duration, signal) {
  const options = { cwd, signal, timeout: 90000, windowsHide: true };
  const source = await probe("video", options);
  const video = source.streams.find((s) => s.codec_type === "video");
  if (!video) throw new MediaError("Select a video file.");
  if (!source.streams.some((s) => s.codec_type === "audio"))
    throw new MediaError("This video has no audio track.");
  const length = Number(video.duration) || Number(source.format?.duration);
  if (!Number.isFinite(length) || length <= 0)
    throw new MediaError("Cannot determine video duration.");
  if (start >= length || start + duration > length + 1e-6)
    throw new MediaError("Selection exceeds the video duration.", 400);

  // Map one audio stream explicitly. Drop container, stream and chapter metadata
  // before the file can reach either the transcript cache or the provider.
  const { stderr } = await run(
    "ffmpeg",
    [
      "-nostdin",
      "-hide_banner",
      "-protocol_whitelist",
      "file,pipe",
      "-ss",
      String(start),
      "-i",
      "video",
      "-t",
      String(duration),
      "-map",
      "0:a:0",
      "-map_metadata",
      "-1",
      "-map_metadata:s",
      "-1",
      "-map_chapters",
      "-1",
      "-ac",
      "1",
      "-ar",
      "16000",
      "-af",
      "silencedetect=n=-36dB:d=0.7",
      "speech.flac",
    ],
    options,
  );
  // Some video streams outlast their audio. A quiet tail isn't a speaking pause.
  const decoded = await probe("speech.flac", options);
  const seconds = Math.min(duration, Number(decoded.format?.duration));
  if (!(seconds > 0)) throw new MediaError("No audio in this selection.");
  return { cuts: pauses(stderr, seconds), seconds };
}
