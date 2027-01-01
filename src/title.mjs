import { writeFile, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { promisify } from "node:util";
import { execFile } from "node:child_process";
const cli = resolve("node_modules/hyperframes/bin/hyperframes.mjs");
export async function titleCard(dir, title, vertical, signal, accent) {
  const color = /^#[a-f0-9]{6}$/i.test(accent) ? accent : "#63ffce";
  const text = title
    .slice(0, 54)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
  const banner = Boolean(accent) && !vertical;
  const [w, h] = banner ? [1280, 320] : vertical ? [720, 1280] : [1280, 720];
  await writeFile(
    dir + "/index.html",
    `<!doctype html><html><head><style>
  body{margin:0}main{width:${w}px;height:${h}px;background:radial-gradient(ellipse at 10% 100%,#185655,transparent 62%),#091321;display:grid;place-items:center}
  h1{margin:0;color:white;font:bold ${banner ? Math.min(132, Math.floor(3100 / Math.max(1, title.length))) : vertical ? 64 : 80}px Arial;text-align:center;letter-spacing:-.04em;max-width:90%;overflow-wrap:anywhere;animation:rise .65s ease-out both}
  h1:before{content:"";display:block;height:8px;width:92px;background:${color};margin:0 auto 16px}
  @keyframes rise{from{opacity:0;transform:translateY(55px) scale(.94)}to{opacity:1;transform:none}}
  </style></head><body><main data-composition-id="title" data-start="0" data-duration="2.5" data-width="${w}" data-height="${h}"><h1>${text}</h1></main></body></html>`,
  );
  const { GROQ_API_KEY, ...env } = process.env;
  await promisify(execFile)(
    process.execPath,
    [
      cli,
      "render",
      ".",
      "-o",
      "card.mp4",
      "--fps",
      "30",
      "--workers",
      "1",
      "--quiet",
    ],
    { cwd: dir, env, timeout: 180000, signal },
  );
  return readFile(dir + "/card.mp4");
}
