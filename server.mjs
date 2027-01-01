import { createServer } from "node:http";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createWriteStream, existsSync } from "node:fs";
import { pipeline } from "node:stream/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import sirv from "sirv";
import { agents } from "./src/agents.mjs";
import { extractSpeech, MediaError } from "./src/media.mjs";
import { titleCard } from "./src/title.mjs";

if (!existsSync(".studio/dist/index.html"))
  throw Error("Run npm run build first");
const serve = sirv(".studio/dist");
const host = "127.0.0.1:4788";
let active = false;
createServer(async (req, res) => {
  const send = (status, value) => {
    res.writeHead(status, {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    });
    res.end(JSON.stringify(value));
  };
  if (req.headers.host !== host) return send(403, "Unknown host");
  res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
  res.setHeader("Cross-Origin-Embedder-Policy", "require-corp");
  res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
  const path = req.url;
  if (path === "/api/status")
    return send(200, { groq: Boolean(process.env.GROQ_API_KEY) });
  if (!path.startsWith("/api/")) return serve(req, res);
  if (
    req.method !== "POST" ||
    req.headers.origin !== "http://" + host ||
    !req.headers["x-syncut"]
  )
    return send(403, "Local editor only");
  if (active) return send(409, "Another job is running");
  if (!(Number(req.headers["content-length"]) <= 1024 ** 3))
    return send(413, "Use a video file under 1 GB");
  let dir;
  const controller = new AbortController();
  res.on("close", () => controller.abort());
  const signal = AbortSignal.any([
    controller.signal,
    AbortSignal.timeout(240000),
  ]);
  active = true;
  try {
    const { start, duration, brief, vertical, accent } = JSON.parse(
      decodeURIComponent(req.headers["x-syncut"]),
    );
    if (typeof brief !== "string" || brief.length > 600)
      return send(400, "Invalid text");
    dir = await mkdtemp(join(tmpdir(), "syncut-"));
    if (path === "/api/title") {
      const data = await titleCard(dir, brief, vertical, signal, accent);
      res.writeHead(200, { "Content-Type": "video/mp4" });
      return res.end(data);
    }
    if (
      !["/api/local", "/api/groq"].includes(path) ||
      !Number.isFinite(start) ||
      start < 0 ||
      !Number.isFinite(duration) ||
      duration <= 0 ||
      duration > 300
    )
      return send(400, "Select a clip up to 5 minutes");
    if (path === "/api/groq" && !process.env.GROQ_API_KEY)
      return send(400, "Set GROQ_API_KEY and restart");
    await pipeline(req, createWriteStream(join(dir, "video")), { signal });
    const { cuts, seconds } = await extractSpeech(dir, start, duration, signal);
    const audio =
      path === "/api/groq" ? await readFile(join(dir, "speech.flac")) : null;
    // Release source footage before a remote request or a successful response.
    await rm(dir, { recursive: true, force: true, maxRetries: 3 });
    dir = undefined;
    if (!audio) return send(200, { cuts, words: [], breaks: [] });
    send(200, await agents(audio, cuts, brief, seconds, signal));
  } catch (e) {
    if (e instanceof MediaError) return send(e.status, e.message);
    const message = /^(Groq \d+|No speech detected|Invalid proposal)$/.test(
      e.message,
    )
      ? e.message
      : path === "/api/title"
        ? "Title failed. Check Chrome and FFmpeg."
        : e.code === "ENOENT"
          ? "Install FFmpeg and ffprobe and restart."
          : "Check the audio track, connection and model settings.";
    if (!res.destroyed) send(422, message);
  } finally {
    active = false;
    if (dir)
      await rm(dir, { recursive: true, force: true, maxRetries: 3 }).catch(
        () => {},
      );
  }
}).listen(4788, "127.0.0.1", () => console.log("SynCut • http://" + host));
