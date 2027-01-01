import { useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { derive, modes } from "./style.mjs";
import { sample } from "./sample.mjs";
import { speech, applyImport } from "./autoPlan.js";
import "./auto.css";
const key = "syncut.styles.v1";
function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    if (Array.isArray(saved?.styles)) return saved;
  } catch {}
  return { styles: [], active: "" };
}
function Settings({ config, save, close }) {
  const [draft, set] = useState(
    config.styles.find((s) => s.id === config.active) ||
      config.styles[0] || { name: "My style", refs: [], mode: 0 },
  );
  const [busy, status] = useState(""),
    [error, warn] = useState(""),
    [groq, available] = useState(false);
  const dialog = useRef(null);
  useEffect(() => {
    dialog.current.showModal();
    fetch("/api/status")
      .then((r) => r.json())
      .then((r) => available(r.groq))
      .catch(() => {});
    return () => dialog.current?.close();
  }, []);
  const update = (patch) => {
    set((prev) => ({ ...prev, ...patch }));
    warn("");
  };
  const profile =
    draft.refs.length === 3 ? derive(draft.refs, draft.mode) : null;
  async function add(files) {
    if (busy) return;
    const list = Array.from(files);
    if (list.length > 3 - draft.refs.length)
      return warn("Choose up to three references in total.");
    const refs = [...draft.refs];
    warn("");
    try {
      for (const file of list) {
        status("Reading reference " + (refs.length + 1) + " of 3…");
        refs.push(await sample(file));
        update({ refs: [...refs] });
      }
    } catch (e) {
      warn(e.message);
    } finally {
      status("");
    }
  }
  function persist(next) {
    try {
      save(next);
    } catch {
      warn("Browser storage full or unavailable. Free space to save styles.");
    }
  }
  function activate() {
    const style = {
      ...draft,
      ...profile,
      id: draft.id || crypto.randomUUID(),
      name: draft.name.trim(),
    };
    persist({
      active: style.id,
      styles: [style, ...config.styles.filter((s) => s.id !== style.id)],
    });
  }
  function stop(e) {
    e.preventDefault();
    e.stopPropagation();
  }
  return createPortal(
    <dialog
      className="sc-dialog"
      ref={dialog}
      aria-label="Auto edit settings"
      onCancel={close}
      onKeyDown={(e) => e.stopPropagation()}
      onDrop={(e) => {
        stop(e);
        add(e.dataTransfer.files);
      }}
      onDragOver={stop}
    >
      <header>
        <div>
          <small>SYNCUT　/　SETTINGS</small>
          <h2>Auto edit</h2>
        </div>
        <button onClick={close} aria-label="Close settings">
          ×
        </button>
      </header>
      <p>
        Save a style once. Drop photos or videos into the editor to apply it
        automatically.
      </p>
      <fieldset disabled={!!busy}>
        <div className="sc-row">
          <select
            aria-label="Saved style"
            value={draft.id || ""}
            onChange={(e) => {
              set(
                config.styles.find((s) => s.id === e.target.value) || {
                  name: "",
                  refs: [],
                  mode: 0,
                },
              );
              warn("");
            }}
          >
            <option value="">＋ New style</option>
            {config.styles.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
                {s.id === config.active ? " · Active" : ""}
              </option>
            ))}
          </select>
          <input
            placeholder="Style name"
            maxLength={32}
            aria-label="Style name"
            value={draft.name}
            onChange={(e) => update({ name: e.target.value })}
          />
        </div>
        <div className="sc-row">
          {modes.map((m, i) => (
            <button
              key={m}
              aria-pressed={draft.mode === i}
              onClick={() => update({ mode: i })}
            >
              {m}
            </button>
          ))}
        </div>
        <strong>References　{draft.refs.length} / 3</strong>
        <div className="sc-row sc-refs">
          {draft.refs.map((r, i) => (
            <button
              key={i}
              title={"Remove " + r.name}
              onClick={() =>
                update({ refs: draft.refs.filter((_, j) => j !== i) })
              }
            >
              <img src={r.thumb} alt={r.name} />
              <b>×</b>
            </button>
          ))}
          {!profile && (
            <label>
              ＋ Add or drop files
              <input
                type="file"
                multiple
                accept="image/*,video/*"
                onChange={(e) => {
                  add(e.target.files);
                  e.target.value = "";
                }}
              />
            </label>
          )}
        </div>
        <p role="status">
          {busy ||
            (profile ? (
              <>
                <i style={{ background: profile.accent }} /> {profile.ratioId}
                　·　{profile.pace}s rhythm　·　{Math.round(profile.zoom * 100)}
                % zoom
              </>
            ) : (
              "Use three photos or videos. Video samples also guide pacing."
            ))}
        </p>
        <p>
          Only thumbnails and style measurements stay in this browser.
          References stay off the timeline.
        </p>
        <label>
          <input
            type="checkbox"
            checked={!!draft.groq}
            disabled={!groq && !draft.groq}
            onChange={(e) => update({ groq: e.target.checked })}
          />{" "}
          Groq captions · send imported video audio to Groq
        </label>
        <p>
          {groq
            ? "Optional. Local silence trimming runs without Groq."
            : "Local silence trimming enabled. Add GROQ_API_KEY to enable captions."}
        </p>
        {error && <p role="alert">{error}</p>}
        <footer>
          {draft.id && (
            <button
              onClick={() => {
                if (confirm("Delete this saved style?"))
                  persist({
                    active: draft.id === config.active ? "" : config.active,
                    styles: config.styles.filter((s) => s.id !== draft.id),
                  });
              }}
            >
              Delete
            </button>
          )}
          {config.active && (
            <button onClick={() => persist({ ...config, active: "" })}>
              Turn off
            </button>
          )}
          <button
            className="sc-save"
            disabled={!profile || !draft.name.trim()}
            onClick={activate}
          >
            Save & activate
          </button>
        </footer>
      </fieldset>
    </dialog>,
    document.body,
  );
}
export function useAutoEdit(editor) {
  const [config, setConfig] = useState(load),
    [open, show] = useState(false);
  const [queue, setQueue] = useState([]),
    [phase, status] = useState("");
  const active = config.styles.find((s) => s.id === config.active);
  const latest = useRef(editor);
  latest.current = editor;
  const job = queue[0];
  function importFiles(files) {
    if (!active) return editor.handleFiles(files);
    const assets =
      editor.handleFiles(files, { insertFirstVisual: false, quiet: true }) ||
      [];
    const jobs = assets
      .filter((a) => ["image", "video"].includes(a.type))
      .map((a) => ({ id: a.id, style: active, name: a.name }));
    if (jobs.length) setQueue((q) => q.concat(jobs));
    else if (assets.length) editor.notify("Audio added to library");
    return assets;
  }
  useEffect(() => {
    if (!job) return;
    const ctl = new AbortController();
    const { signal } = ctl;
    let timer;
    function finish() {
      if (!signal.aborted) setQueue((q) => q.slice(1));
    }
    function fail(e) {
      if (!signal.aborted) {
        latest.current.notify(e.message || "Auto edit failed");
        finish();
      }
    }
    const start = Date.now();
    function poll(data) {
      if (signal.aborted) return;
      const e = latest.current,
        asset = e.userAssets.find((a) => a.id === job.id);
      if (!asset) return finish();
      if (asset.mediaUnavailable) return fail(Error("Cannot read " + job.name));
      if (asset.preparing || !asset.width || e.isEditorBusy()) {
        if (Date.now() - start > 300000)
          return fail(Error("Auto edit timed out. File kept in library."));
        status(e.isEditorBusy() ? "Waiting for editor" : "Preparing");
        timer = setTimeout(() => poll(data), 150);
        return;
      }
      if (!data) {
        status(
          asset.type === "image"
            ? "Styling"
            : job.style.groq
              ? "Analyzing speech"
              : "Checking pauses",
        );
        speech(asset, job.style, signal).then(poll).catch(fail);
        return;
      }
      try {
        applyImport(e, asset, job.style, data);
        finish();
      } catch (err) {
        fail(err);
      }
    }
    poll();
    return () => {
      ctl.abort();
      clearTimeout(timer);
    };
  }, [job]);
  return {
    importFiles,
    open: () => show(true),
    button: (
      <button
        className="sc-open"
        data-on={!!active}
        title={active?.name || "Set up automatic editing"}
        onClick={() => show(true)}
      >
        {active ? "✦ " + active.name : "✦ Auto edit"}
      </button>
    ),
    ui: (
      <>
        {open && (
          <Settings
            config={config}
            close={() => show(false)}
            save={(next) => {
              localStorage.setItem(key, JSON.stringify(next));
              setConfig(next);
              show(false);
            }}
          />
        )}
        {job && (
          <aside className="sc-job" role="status">
            <span>
              {phase} · {job.name} ({queue.length})
            </span>
            <button onClick={() => setQueue([])}>Cancel all</button>
          </aside>
        )}
      </>
    ),
  };
}
