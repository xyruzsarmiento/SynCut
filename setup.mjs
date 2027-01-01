import { digest, ensureInstall, matches } from "./install.mjs";
import { execFileSync } from "node:child_process";
import { existsSync, writeFileSync, copyFileSync } from "node:fs";
const pin = "1944e269faa7172670533228fbc6d06d652a23b0";
const cwd = ".studio";
const run = (cmd, args) => execFileSync(cmd, args, { cwd, stdio: "inherit" });
const inputs = [
  "AutoEdit.jsx",
  "Desk.jsx",
  "auto.css",
  "style.mjs",
  "sample.mjs",
  "autoPlan.js",
  "layers.js",
  "director.mjs",
  "Swarm.jsx",
  "swarm.css",
  "timing.mjs",
];
const stamp = cwd + "/dist/.syncut-built";
const hash = digest([
  "setup.mjs",
  "install.mjs",
  "package-lock.json",
  ...inputs.map((name) => "src/" + name),
]);
if (process.argv.includes("--launch")) {
  ensureInstall(".", ["sirv/package.json", "hyperframes/bin/hyperframes.mjs"]);
  if (matches(stamp, hash) && existsSync(cwd + "/dist/index.html"))
    process.exit(0);
}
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
ensureInstall(cwd, [
  "vite/bin/vite.js",
  "@vitejs/plugin-react/package.json",
  "react/package.json",
]);
function patch(path, fn) {
  const source = git("show", "HEAD:" + path);
  const next = fn(source);
  if (next === source) throw Error("Patch failed: " + path);
  writeFileSync(cwd + "/" + path, next + "\n");
}
patch(
  "src/App.jsx",
  (s) =>
    'import {useAutoEdit as useDropStyle} from "./AutoEdit.jsx";\nimport {Swarm} from "./Swarm.jsx";\n' +
    s
      .replace(
        "const webMcp = useWebMcpEditor",
        `const dropStyle=useDropStyle({isCompactViewport,musicName,musicBlob,addMusic:async file=>{
       if(trackLocks.music || isEditorBusy())return notify("Unlock the music track and wait for the editor to be idle")
       try{
         const decoded=await decodeWaveform(file,96)
         replaceMusic(file,decoded.duration,decoded.peaks,file.name,"Music added",{focusAudio:false})
       }catch{notify("Could not decode music")}
    },visualSegments,visualOverlaySegments,captionSegments,audioSegments,fileInputRef,seekTo,userAssets,handleFiles,isEditorBusy,getProjectSnapshot,getBrowserRuntimeProject,applyBrowserReview,rippleEditing,trackLocks,captionTimeline,notify});
    const webMcp = useWebMcpEditor`,
      )
      .replace(
        "...templateMedia.overlays];",
        `...templateMedia.overlays.map(c=>{
        if(c.generatedBy!=="SynCut"||!c.blob||c.src)return c;
        const src=URL.createObjectURL(c.blob);imageUrlRefs.current.add(src);return {...c,src}
      })];`,
      )
      .replace(
        "editor-grid ${compactRail",
        'editor-grid ${dropStyle.focus ? "sc-focus" : ""} ${compactRail',
      )
      .replace(
        "<EditorSidebar model={{",
        "{dropStyle.panel}<EditorSidebar model={{",
      )
      .replace("handleFiles(files);", "dropStyle.importFiles(files);")
      .replace(
        "handleFiles(event.target.files);",
        "dropStyle.importFiles(event.target.files);",
      )
      .replace(
        "handleCaptionPositionChange, handleFiles,",
        "handleCaptionPositionChange, handleFiles:dropStyle.importFiles,",
      )
      .replace(
        "<Topbar",
        `{dropStyle.ui}<Topbar dropStyle={dropStyle}
        swarm={<Swarm {...{clip:selectedVisualSegment, version:historySignature, getProjectSnapshot,
        getBrowserRuntimeProject, applyBrowserReview, rippleEditing, handleFiles, isEditorBusy, seekTo, captionSegments, captionTimeline, trackLocks, audioSegments}} />}`,
      ),
);
patch("src/hooks/useVideoExport.js", (s) =>
  s.replace(
    "downloadBlob(blob, fileName);",
    '$& window.dispatchEvent(new CustomEvent("syncut-export",{detail:{blob,fileName}}));',
  ),
);
patch("src/components/Topbar.jsx", (s) =>
  s
    .replace("function Topbar({", "function Topbar({swarm,dropStyle,")
    .replace(
      '<div className="settings-panel">',
      '$&<button className="sc-open" onClick={()=>{setShowSettings(false);dropStyle.open()}}>✦ Auto edit</button>',
    )
    .replace(
      /<img className="studio-brand".*?\/>/,
      '<strong style={{color:"#76ead2",letterSpacing:"-.6px",fontSize:18}}>SynCut</strong>',
    )
    .replace(
      /<nav className="topbar-community-links"[\s\S]*?<\/nav>/,
      "{dropStyle.button}{swarm}",
    ),
);
patch(
  "src/lib/captionFonts.js",
  (s) =>
    'import {wordRange} from "../director.mjs";\n' +
    s
      .replace(
        "resolveCaptionStyleForSegment(captionStyle = {}, segment = null)",
        "resolveCaptionStyleForSegment(captionStyle = {}, segment = null, time)",
      )
      .replace(
        "highlightRanges: segment?.highlightRanges || []",
        "highlightRanges: wordRange(segment,time)",
      ),
);
for (const [file, clock] of [
  ["components/PreviewStage.jsx", "currentTime"],
  ["lib/offlineVideoExport.js", "time"],
  ["lib/media.js", "elapsed"],
]) {
  patch("src/" + file, (s) =>
    s.replace(
      /resolveCaptionStyleForSegment\(([^,]+), (activeCaptionSegment|caption)\)/g,
      `resolveCaptionStyleForSegment($1, $2, ${clock})`,
    ),
  );
}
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
patch(
  "src/lib/silenceRemoval.js",
  (s) =>
    'import {retimeWords} from "../timing.mjs";\n' +
    s.replace(
      "const item = { ...caption, ...range, id: i ? crypto.randomUUID() : caption.id };",
      "$&\n      if (Array.isArray(caption.words)) item.words = retimeWords(caption.words, clock, range);",
    ),
);
patch("vite.config.mjs", (s) =>
  s
    .replace(
      "agentDiscoveryPlugin(), wanProxyPlugin(), react(), vibegarden()",
      "react()",
    )
    .replace(/^import (vibegarden|\{ wanProxyPlugin \}).*$/gm, "")
    .replace(
      "agentDiscoveryLinkHeader, agentDiscoveryPlugin",
      "agentDiscoveryLinkHeader",
    ),
);
for (const name of inputs) copyFileSync("src/" + name, cwd + "/src/" + name);
run(process.execPath, [
  "node_modules/vite/bin/vite.js",
  "build",
  "--logLevel",
  "warn",
]);
writeFileSync(stamp, hash);
