import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Sparkle, X, Play, FilmStrip } from "@phosphor-icons/react";
import {
  buildSilenceRemovalReview,
  canRemovePauses,
  planCaptionCuts,
} from "./lib/silenceRemoval.js";
import { browserProjectFingerprint } from "./lib/browserEditPlan.js";
import { cuesAfterCuts } from "./timing.mjs";
import "./swarm.css";

export function Swarm({
  clip,
  version,
  getProjectSnapshot,
  getBrowserRuntimeProject,
  applyBrowserReview,
  rippleEditing,
  handleFiles,
  isEditorBusy,
  seekTo,
  captionSegments,
  captionTimeline,
  trackLocks,
  audioSegments,
}) {
  const [open, show] = useState(false),
    [cloud, enable] = useState(false),
    [key, available] = useState(false);
  const [brief, write] = useState(
    "Keep the best take. Cut filler and preserve dramatic pauses.",
  );
  const [title, name] = useState(""),
    [vertical, orient] = useState(true);
  const [draft, set] = useState(null),
    [msg, say] = useState(""),
    [busy, work] = useState(false);
  const [captions, include] = useState(true);
  const job = useRef();
  useEffect(() => {
    fetch("/api/status")
      .then((r) => r.json())
      .then((r) => available(r.groq))
      .catch(() => {});
  }, []);
  const stale =
    draft &&
    (draft.version !== version ||
      draft.id !== clip?.id ||
      draft.ripple !== rippleEditing);
  const chosen = draft?.cuts.filter((c) => c.enabled) || [];
  const cues =
    draft && captions
      ? cuesAfterCuts(
          draft.words,
          chosen,
          draft.offset,
          draft.breaks,
          draft.duration,
        )
      : [];
  const impact =
    !stale && chosen.length && captionSegments.length
      ? planCaptionCuts(
          {
            trackLocks,
            audioSegments,
            captionSegments: captionSegments.map((c, i) => ({
              ...c,
              ...captionTimeline[i],
            })),
          },
          chosen.map((c) => ({
            start: draft.offset + c.start,
            end: draft.offset + c.end,
          })),
          { rippleEditing, syncCaptions: true },
        ).impact
      : null;
  const fingerprint = (p, r) =>
    browserProjectFingerprint(p, rippleEditing, r.visualSegments, r);
  async function run(card = false) {
    const controller = new AbortController();
    job.current = controller;
    const signal = controller.signal;
    work(true);
    say("");
    try {
      const p = getProjectSnapshot(),
        r = getBrowserRuntimeProject();
      const index = r.visualSegments.findIndex((s) => s.id === clip?.id);
      if (!card) {
        set(null);
        if (
          index < 0 ||
          !canRemovePauses(clip, r.visualSegments[index - 1]) ||
          Number(clip.playbackRate || 1) !== 1
        )
          throw Error("Select a plain 1× video on the main track first.");
        if (isEditorBusy() || p.trackLocks?.image)
          throw Error("Wait for import or unlock the video track.");
        if (clip.duration > 300)
          throw Error("Trim to five minutes or less first.");
      }
      const body = card
        ? ""
        : clip.blob instanceof Blob
          ? clip.blob
          : await (await fetch(clip.src, { signal })).blob();
      const settings = {
        start: clip?.sourceStart || 0,
        duration: clip?.duration,
        brief: card ? title : brief,
        vertical,
      };
      const res = await fetch(
        "/api/" + (card ? "title" : cloud ? "groq" : "local"),
        {
          method: "POST",
          body,
          signal,
          headers: { "x-syncut": encodeURIComponent(JSON.stringify(settings)) },
        },
      );
      if (!res.ok) throw Error(await res.json());
      if (card) {
        const file = new File([await res.blob()], "SynCut title.mp4", {
          type: "video/mp4",
        });
        await handleFiles([file]);
        say("Title imported into Media.");
        return;
      }
      const data = await res.json();
      if (!data.words.length && !data.cuts.length) {
        say("No internal pauses of at least 0.7 seconds found.");
        return;
      }
      const offset = r.visualSegments
        .slice(0, index)
        .reduce((n, c) => n + c.duration, 0);
      set({
        ...data,
        offset,
        duration: clip.duration,
        id: clip.id,
        version,
        ripple: rippleEditing,
        fingerprint: fingerprint(p, r),
      });
      if (data.title) name(data.title);
      include(!p.captionSegments?.length && !p.trackLocks?.caption);
    } catch (e) {
      say(signal.aborted ? "Cancelled" : e.message);
    } finally {
      work(false);
    }
  }
  function apply() {
    try {
      const p = getProjectSnapshot(),
        r = getBrowserRuntimeProject();
      if (isEditorBusy() || stale || draft.fingerprint !== fingerprint(p, r))
        throw Error("Timeline changed. Run again.");
      const review = chosen.length
        ? buildSilenceRemovalReview(p, r, clip.id, chosen, rippleEditing, {
            syncCaptions: true,
          })
        : {
            project: structuredClone(p),
            fingerprint: draft.fingerprint,
            hasChanges: true,
            mediaOrigins: {},
            duration: r.visualSegments.reduce((n, c) => n + c.duration, 0),
            focusTime: draft.offset,
          };
      if (cues.length) {
        if (p.captionSegments?.length || p.trackLocks?.caption)
          throw Error(
            "Captions already exist or are locked. Uncheck captions to keep them.",
          );
        review.project.captionSegments = cues.map((c) => ({
          ...c,
          id: crypto.randomUUID(),
          audioSegmentId: "",
        }));
        review.project.captionsEnabled = true;
      }
      applyBrowserReview(review, "SynCut • Draft applied");
      set(null);
      show(false);
      say("");
    } catch (e) {
      say(e.message || e.code || "Review the selected cuts.");
    }
  }
  return (
    <>
      <button className="sc-launch" onClick={() => show(!open)}>
        <Sparkle weight="fill" size={16} /> Swarm
      </button>
      {open &&
        createPortal(
          <aside
            className="sc"
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === "Escape") show(false);
            }}
          >
            <header>
              <strong>
                SynCut <span>/ Swarm</span>
              </strong>
              <button aria-label="Close swarm" onClick={() => show(false)}>
                <X />
              </button>
            </header>
            <p>
              {clip?.type === "video"
                ? "Selected video · " + clip.duration.toFixed(1) + "s"
                : "Add a video to the timeline to start."}
            </p>
            <div className="sc-tabs">
              {["Local cuts", "Groq AI"].map((s, i) => (
                <button
                  key={s}
                  disabled={busy}
                  aria-pressed={cloud === !!i}
                  onClick={() => {
                    enable(!!i);
                    set(null);
                    say("");
                  }}
                >
                  {s}
                </button>
              ))}
            </div>
            {cloud ? (
              <>
                <textarea
                  aria-label="Editing brief"
                  maxLength={600}
                  value={brief}
                  onChange={(e) => {
                    write(e.target.value);
                    set(null);
                  }}
                  disabled={busy}
                />
                <p>
                  {key
                    ? "Run sends selected audio, transcript and brief to Groq. Video stays local."
                    : "Add GROQ_API_KEY to .env and restart. Local cuts need no key."}
                </p>
              </>
            ) : (
              <p>
                Find quiet gaps of at least 0.7s with FFmpeg. Keep a little
                breathing room on both sides.
              </p>
            )}
            {busy ? (
              <button className="cta" onClick={() => job.current.abort()}>
                Working… Cancel
              </button>
            ) : (
              <button
                className="cta"
                disabled={cloud && !key}
                onClick={() => run()}
              >
                {cloud ? "Run AI editors" : "Find pauses"}
              </button>
            )}
            {msg && <p role="status">{msg}</p>}
            {draft &&
              (stale ? (
                <p>Selection or timeline changed. Run again.</p>
              ) : (
                <section>
                  <b>
                    Review ·{" "}
                    {chosen.reduce((n, c) => n + c.end - c.start, 0).toFixed(2)}
                    s removed
                  </b>
                  <p>
                    Ripple {rippleEditing ? "on" : "off"} · Play jumps to the
                    original footage.
                  </p>
                  {impact && (
                    <p role="status">
                      Existing captions · {impact.moved} retimed ·{" "}
                      {impact.removed} removed · {impact.fixed} fixed
                    </p>
                  )}
                  {draft.cuts.map((c, i) => (
                    <div className="sc-row" key={i}>
                      <label>
                        <input
                          type="checkbox"
                          checked={c.enabled}
                          onChange={() =>
                            set({
                              ...draft,
                              cuts: draft.cuts.map((x) =>
                                x === c ? { ...x, enabled: !x.enabled } : x,
                              ),
                            })
                          }
                        />
                        {c.start.toFixed(2)}–{c.end.toFixed(2)}s · {c.reason}
                      </label>
                      <button
                        title="Seek to cut"
                        onClick={() =>
                          seekTo(Math.max(0, draft.offset + c.start - 0.4))
                        }
                      >
                        <Play />
                      </button>
                    </div>
                  ))}
                  {!!draft.words.length && (
                    <>
                      <label>
                        <input
                          type="checkbox"
                          checked={captions}
                          onChange={() => include(!captions)}
                        />{" "}
                        Add captions to empty track
                      </label>
                      <details>
                        <summary>Transcript</summary>
                        {draft.words.map((w) => w.word).join(" ")}
                      </details>
                    </>
                  )}
                  <button
                    className="cta"
                    disabled={busy || (!chosen.length && !cues.length)}
                    onClick={apply}
                  >
                    Apply to timeline
                  </button>
                </section>
              ))}
            <section>
              <b>
                <FilmStrip /> HyperFrames title
              </b>
              <input
                placeholder="Opening title"
                value={title}
                maxLength={54}
                onChange={(e) => name(e.target.value)}
              />
              <div className="sc-row">
                <label>
                  <input
                    type="checkbox"
                    checked={vertical}
                    onChange={() => orient(!vertical)}
                  />{" "}
                  Vertical
                </label>
                <button
                  disabled={!title.trim() || busy}
                  onClick={() => run(true)}
                >
                  Render & import
                </button>
              </div>
            </section>
          </aside>,
          document.body,
        )}
    </>
  );
}
