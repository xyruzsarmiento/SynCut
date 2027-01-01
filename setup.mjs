import { execFileSync } from "node:child_process";
import { existsSync, writeFileSync, copyFileSync } from "node:fs";
const pin = "1944e269faa7172670533228fbc6d06d652a23b0";
const cwd = ".studio";
const run = (cmd, args) => execFileSync(cmd, args, { cwd, stdio: "inherit" });
if (!existsSync(cwd)) {
  execFileSync("git", ["init", cwd], { stdio: "inherit" });
}
if (!existsSync(cwd + "/src/App.jsx")) {
  run("git", [
    "fetch",
    "--depth=1",
    "https://github.com/MartinDelophy/ai-video-editor.git",
    pin,
  ]);
  run("git", ["checkout", "--detach", pin]);
}
const git = (...args) =>
  execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    maxBuffer: 2e6,
  }).trimEnd();
if (git("rev-parse", "HEAD") !== pin)
  throw Error("Unexpected .studio revision");
if (!existsSync(cwd + "/node_modules/vite/package.json")) {
  run(process.execPath, [
    process.env.npm_execpath,
    "ci",
    "--ignore-scripts",
    "--no-audit",
    "--no-fund",
  ]);
}
function patch(path, fn) {
  const source = git("show", "HEAD:" + path);
  const next = fn(source);
  if (next === source) throw Error("Patch failed: " + path);
  writeFileSync(cwd + "/" + path, next + "\n");
}
patch(
  "src/App.jsx",
  (s) =>
    'import {Swarm} from "./Swarm.jsx";\n' +
    s.replace(
      "<Topbar",
      `<Topbar
        swarm={<Swarm {...{clip:selectedVisualSegment, version:historySignature, getProjectSnapshot,
        getBrowserRuntimeProject, applyBrowserReview, rippleEditing, handleFiles, isEditorBusy, seekTo}} />}`,
    ),
);
patch("src/components/Topbar.jsx", (s) =>
  s
    .replace("function Topbar({", "function Topbar({swarm,")
    .replace(
      /<img className="studio-brand".*?\/>/,
      '<strong style={{color:"#76ead2",letterSpacing:"-.6px",fontSize:18}}>SynCut</strong>',
    )
    .replace(
      /<nav className="topbar-community-links"[\s\S]*?<\/nav>/,
      "{swarm}",
    ),
);
patch("index.html", (s) =>
  s.replace(/<title>[\s\S]*?<\/head>/, "<title>SynCut • Studio</title></head>"),
);
patch("src/components/LanguageIntro.jsx", (s) =>
  s
    .replace("<strong>Timeline Studio</strong>", "<strong>SynCut</strong>")
    .replace(
      /<img src="\/icons\/timeline-studio-icon.svg".*?\/>/,
      '<span style={{fontSize:30,color:"#74efcf"}}>✦</span>',
    ),
);
patch("src/lib/exportSettings.js", (s) =>
  s.replace('fileName: "ai-voiceover"', 'fileName: "SynCut"'),
);
patch("vite.config.mjs", (s) =>
  s.replace(
    "agentDiscoveryPlugin(), wanProxyPlugin(), react(), vibegarden()",
    "react()",
  ),
);
for (const name of ["Swarm.jsx", "swarm.css", "timing.mjs"])
  copyFileSync("src/" + name, cwd + "/src/" + name);
run(process.execPath, [
  "node_modules/vite/bin/vite.js",
  "build",
  "--logLevel",
  "warn",
]);
