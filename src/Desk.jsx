import { useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { presets, derive } from "./style.mjs";

export function ExportPreview() {
  const [file, set] = useState(null),
    ref = useRef(null);
  useEffect(() => {
    const done = (e) => set(e.detail);
    window.addEventListener("syncut-export", done);
    return () => window.removeEventListener("syncut-export", done);
  }, []);
  useEffect(() => {
    if (!file) return;
    const dialog = ref.current,
      url = URL.createObjectURL(file.blob);
    dialog.querySelector("video").src = url;
    dialog.querySelector("a").href = url;
    dialog.showModal();
    return () => {
      dialog.close();
      URL.revokeObjectURL(url);
    };
  }, [file]);
  return (
    file &&
    createPortal(
      <dialog
        ref={ref}
        className="sc-dialog sc-export"
        onCancel={() => set(null)}
        onKeyDown={(e) => e.stopPropagation()}
      >
        <video
          muted
          controls
          playsInline
          autoPlay
          loop
          onError={(e) => (e.target.nextSibling.hidden = false)}
        />
        <p hidden>Preview unavailable in this browser.</p>
        <div>
          <strong>✓</strong>
          <h2>Exported!</h2>
          <p>
            {file.fileName} · {(file.blob.size / 1048576).toFixed(1)} MB
          </p>
          <a download={file.fileName}>Download again</a>
          <button onClick={() => set(null)}>Back to editing</button>
        </div>
      </dialog>,
      document.body,
    )
  );
}
function Frame({ asset, time }) {
  const ref = useRef();
  useEffect(() => {
    if (!asset?.blob) return;
    const url = URL.createObjectURL(asset.blob);
    ref.current.src = url;
    if (asset.type === "video") ref.current.currentTime = time;
    return () => URL.revokeObjectURL(url);
  }, [asset?.blob, time]);
  return asset?.type === "video" ? (
    <video muted playsInline ref={ref} />
  ) : (
    <img ref={ref} alt="" />
  );
}
function Log({ editor }) {
  const {
    visualSegments: clips,
    captionSegments,
    visualOverlaySegments,
    audioSegments,
    userAssets,
  } = editor;
  const [selected, select] = useState("");
  let length = 0,
    removed = 0;
  const cuts = [];
  for (const c of clips) {
    length += c.duration;
    const cut = c.generationMetadata?.removed;
    if (!cut) continue;
    removed += cut.end - cut.start;
    cuts.push({
      ...cut,
      id: c.id,
      at: length,
      asset: userAssets.find((a) => a.id === c.assetId),
    });
  }
  const item = cuts.find((c) => c.id === selected) || cuts.at(-1);
  const rows = [
    ...cuts.map((c) => [c.at, "CUT", c.reason || "Speech edit", c.id]),
    ...visualOverlaySegments.map((c) => [c.start, "GFX", c.name]),
    ...captionSegments.map((c) => [c.start, "CAP", c.text]),
    ...audioSegments.map((c) => [c.start, "SFX", c.name]),
  ].sort((a, b) => a[0] - b[0]);
  return (
    <>
      <div className="sc-stats">
        {[
          [cuts.length, "Cuts"],
          [clips.length, "Clips"],
          [visualOverlaySegments.length, "Graphics"],
          [audioSegments.length, "Audio"],
          [captionSegments.length, "Captions"],
          [removed.toFixed(1) + "s", "Removed"],
        ].map(([n, label]) => (
          <div key={label}>
            <b>{n}</b>
            {label}
          </div>
        ))}
      </div>
      {item && (
        <div className="sc-compare">
          <Frame asset={item.asset} time={Math.max(0, item.start - 0.05)} />
          <div>
            ✂<br />−{(item.end - item.start).toFixed(2)} s
            <small>{item.reason || "Speech edit"}</small>
          </div>
          <Frame asset={item.asset} time={item.end} />
        </div>
      )}
      <h4>EDIT LOG　·　{length.toFixed(2)}s timeline</h4>
      {rows.length === 0 && <p>Cuts and generated layers will appear here.</p>}
      {rows.map(([t, type, title, id], i) => (
        <button
          className="sc-entry"
          key={i}
          onClick={() => {
            if (id) select(id);
            editor.seekTo(t);
          }}
        >
          <time>{t.toFixed(2)}s</time>
          <b>{type}</b>
          {title}
        </button>
      ))}
    </>
  );
}
export function Desk({
  editor,
  styles,
  active,
  source,
  change,
  tab,
  setTab,
  phase,
  events,
  job,
  result,
  settings,
  manual,
}) {
  const music = useRef(null);
  const [groq, setGroq] = useState(false);
  useEffect(() => {
    fetch("/api/status")
      .then((r) => r.json())
      .then((d) => setGroq(d.groq))
      .catch(() => {});
  }, []);
  const patch = (fields) => change({ ...active, ...fields });
  const pick = () => editor.fileInputRef.current?.click();
  const files = editor.userAssets.filter((a) =>
    ["video", "image"].includes(a.type),
  );
  const tabs = ["Media", "Edit", "Styles", "Edit log"];
  return (
    <section className="sc-desk">
      <div className="sc-tabs">
        {tabs.map((t) => (
          <button key={t} aria-pressed={tab === t} onClick={() => setTab(t)}>
            {t}
          </button>
        ))}
        <button onClick={manual}>Tracks & tools ↗</button>
      </div>
      <div className="sc-scroll" key={tab}>
        {job && (
          <div className="sc-live">
            <b>{phase || "Preparing"}</b>　{job.name}
            <progress />
            {events
              .slice(-5, -1)
              .reverse()
              .map((e, i) => (
                <small key={i}>✓　{e}</small>
              ))}
          </div>
        )}
        {tab === "Edit log" ? (
          <>
            {!job && result && <p>{result}</p>}
            <Log editor={editor} />
          </>
        ) : (
          <>
            <div className="sc-line">
              <select
                aria-label="Automatic style"
                value={active?.id || ""}
                onChange={(e) =>
                  change(styles.find((s) => s.id === e.target.value))
                }
              >
                <option value="">Auto edit off</option>
                {styles.map((s) => (
                  <option value={s.id} key={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
              <button onClick={settings}>＋ Reference style</button>
            </div>
            {tab === "Media" && (
              <>
                <button className="sc-drop" onClick={pick}>
                  <b>＋</b>Drop videos or photos here
                  <small>or pick files from this device</small>
                </button>
                <button className="sc-action" onClick={pick}>
                  {active ? "✦  Import & auto edit" : "Import media"}
                </button>
                <p>
                  {active
                    ? active.name +
                      " · " +
                      active.ratioId +
                      " · " +
                      (active.groq
                        ? "Groq captions and story"
                        : "Local editing · Enable Groq in Edit for captions")
                    : "Choose a style above to enable automatic editing."}
                </p>
                <input
                  hidden
                  ref={music}
                  type="file"
                  accept="audio/*"
                  onChange={(e) => {
                    const file = e.target.files[0];
                    e.target.value = "";
                    if (
                      file &&
                      (!editor.musicBlob ||
                        confirm("Replace the current music track?"))
                    )
                      editor.addMusic(file);
                  }}
                />
                <button disabled={!!job} onClick={() => music.current.click()}>
                  ♫　
                  {editor.musicBlob
                    ? "Replace music · " + editor.musicName
                    : "Add background music"}
                </button>
                <h4>MEDIA　/　{files.length}</h4>
                {files.map((a) => (
                  <div className="sc-file" key={a.id}>
                    {a.name}
                    <small>
                      {a.preparing
                        ? "Preparing"
                        : a.type === "video"
                          ? a.duration?.toFixed(1) + "s"
                          : "Photo"}
                    </small>
                  </div>
                ))}
              </>
            )}
            {active && tab === "Styles" && (
              <>
                <div className="sc-stylecard">
                  <div
                    style={{
                      color: active.accent,
                      fontFamily: active.font || "Arial",
                    }}
                  >
                    <small>{active.poster ? "for I am" : "Your next"}</small>
                    {active.poster ? "DOOM" : "STORY"}
                  </div>
                  <section>
                    <b>{active.name}</b>
                    <p>
                      {active.ratioId}　·　{active.pace}s rhythm　·　
                      {Math.round(active.zoom * 100)}% zoom
                    </p>
                    {active.refs.map((r, i) => (
                      <img key={i} src={r.thumb} alt={r.name} />
                    ))}
                  </section>
                </div>
                <div className="sc-line">
                  <label>
                    Accent{" "}
                    <input
                      type="color"
                      value={active.accent}
                      onChange={(e) => patch({ accent: e.target.value })}
                    />
                  </label>
                  <button
                    onClick={() =>
                      patch({
                        accent: (
                          presets.find((p) => p.id === active.id) ||
                          derive(active.refs, active.mode)
                        ).accent,
                      })
                    }
                  >
                    Reset color
                  </button>
                  <select
                    aria-label="Graphic font"
                    value={active.font || "Arial"}
                    onChange={(e) => patch({ font: e.target.value })}
                  >
                    {["Arial", "Impact", "Georgia", "Courier New"].map((f) => (
                      <option key={f}>{f}</option>
                    ))}
                  </select>
                </div>
                <label>
                  <input
                    type="checkbox"
                    checked={!!active.poster}
                    onChange={(e) => patch({ poster: e.target.checked })}
                  />{" "}
                  Poster words · oversized keyword
                </label>
                <label>
                  Rhythm　{active.pace}s{" "}
                  <input
                    type="range"
                    min="1.2"
                    max="6"
                    step=".1"
                    value={active.pace}
                    onChange={(e) => patch({ pace: Number(e.target.value) })}
                  />
                </label>
              </>
            )}
            {active && tab === "Edit" && (
              <>
                <input
                  aria-label="Opening title"
                  placeholder="Opening title (optional)"
                  maxLength={52}
                  value={active.hook || ""}
                  onChange={(e) => patch({ hook: e.target.value })}
                />
                {Object.entries({
                  graphics: "Animated graphics",
                  sound: "Transition sound effects",
                  groq: "Groq captions and story · sends source audio to Groq",
                  trimSpeech: "Remove suggested fillers and repeats",
                  hyper: "HyperFrames opening title",
                }).map(([k, title]) => {
                  if (
                    (k === "hyper" && (active.mode !== 2 || active.poster)) ||
                    (k === "trimSpeech" && !active.groq)
                  )
                    return null;
                  return (
                    <label key={k}>
                      <input
                        type="checkbox"
                        disabled={
                          k === "groq"
                            ? !groq && !active.groq
                            : ["hyper", "sound"].includes(k) &&
                              active.graphics === false
                        }
                        checked={
                          ["trimSpeech", "groq"].includes(k)
                            ? !!active[k]
                            : active[k] !== false
                        }
                        onChange={(e) => patch({ [k]: e.target.checked })}
                      />
                      {title}
                    </label>
                  );
                })}
                {!groq && (
                  <p>
                    Add GROQ_API_KEY to enable transcription. Local cuts work
                    offline.
                  </p>
                )}
                {active.groq && (
                  <input
                    aria-label="Editing brief"
                    maxLength={380}
                    placeholder="Tell Groq what to keep or emphasize"
                    value={active.brief || ""}
                    onChange={(e) => patch({ brief: e.target.value })}
                  />
                )}
              </>
            )}
            {tab !== "Media" && active && (
              <>
                <button
                  disabled={!source || !!job}
                  className="sc-action"
                  onClick={() => change(active, true)}
                >
                  Use this on draft
                </button>
                <p>
                  Saved for future drops.{" "}
                  {source
                    ? "Rebuild from " + source.name + " · Undo available."
                    : "Rebuilding requires one source without unrelated tracks."}
                </p>
              </>
            )}
          </>
        )}
      </div>
    </section>
  );
}
