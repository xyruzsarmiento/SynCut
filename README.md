# SynCut

A local browser video editor. Drop a clip for an automatic first edit, save a custom look from three references, or use **Swarm** to review individual cuts. Both workflows leave an editable timeline.

## Start on Windows

Install [Node.js 24 LTS](https://nodejs.org/), [Git](https://git-scm.com/downloads), [FFmpeg](https://ffmpeg.org/download.html) on PATH and Chrome. Open a new terminal.

```powershell
git clone https://github.com/xyruzsarmiento/SynCut.git
cd SynCut
.\Start-SynCut.cmd
```

The launcher downloads and builds the pinned editor on first use. It checks dependency and editor versions on subsequent launches and rebuilds when the UI changes. Make sure both ffmpeg and ffprobe are on PATH. Allow several minutes and a few GB of free disk space. Keep the terminal open while editing. Stop with Ctrl+C. The local address is [127.0.0.1:4788](http://127.0.0.1:4788).

For a manual install or after pulling updates, run these commands in the repo.

```sh
npm ci
npm run build
npm start
```

## Auto studio

On a fresh browser profile Talking head is active. Drop a video or photo directly into SynCut. Existing saved styles and an explicit off setting take precedence. Automatic editing starts on import. Export stays manual so you can review the result.

At desktop widths of at least 1280 pixels, the preview sits beside four tabs.

- **Media** selects a saved style or built-in preset and imports footage. Add your own background music after the edit. Music is a separate track and blocks rebuilding the draft until removed.
- **Edit** saves an optional opening title, graphics, sound effects and Groq preferences per style. With Groq enabled you can also enter a story brief. An opening title needs graphics enabled.
- **Styles** changes accent, graphic font, pacing and poster typography. Poster words puts the last word in large type under a smaller lead-in. Enter an opening title or enable Groq for spoken phrases. Poster mode uses local graphics instead of the HyperFrames title. **Use this on draft** rebuilds an eligible single source.
- **Edit log** shows processing steps, then source frames around a removed section, counts and timeline events. Click a row to seek. Cut information describes the original auto edit and may become outdated after manual trims.

Use **Full editor** to access the media library and inspectors. **Auto studio** switches back. Smaller windows use the regular editor and the auto-edit settings shortcut. After video export you can play the file, download a second copy or return to the timeline.

## Save a reference style

1. Choose **Settings → Auto edit** or the **✦ Auto edit** shortcut. Name your style and choose Talking head, Storytelling or Motion graphics. These presets control zoom strength, timing and caption size.
2. Add three reference photos or browser-playable videos. SynCut estimates framing, warmth, saturation and an accent color. It samples video frames twice per second for up to 20 seconds to estimate motion and pacing. Photo-only styles use preset timing. This approximates a look. It doesn't generate illustrations, recreate specific graphics or copy soundtracks.
3. Turn on **Groq AI** for transcription, animated word highlights, an opening title and key phrases. This sends audio from the current rebuild and future eligible imports to Groq through the local server. Leave it off for local editing. Spoken-word cuts require a separate opt-in. Review those edits before publishing.
4. Click **Save & activate** once. If you already imported a single source, leave **Rebuild current edit** checked and use **Save & edit now** to replace the edit from the original in the library. This discards changes to that source in the current edit, including adjustments to its generated layers. Undo restores the previous edit. Uncheck it for future imports only. The shortcut shows the active name. Drop files into the media panel or canvas, or use the file picker. SynCut queues them in order and appends each result automatically. The first visual sets the canvas ratio and fills the frame, which can crop edges. Later imports keep the project ratio.
5. Edit the keyframes, cuts and captions directly. Ctrl+Z undoes one completed import at a time. **Cancel all** stops pending imports and keeps the files in the library. Use **Turn off** to restore manual imports. Choose **＋ New style** to save another profile.

### What happens after import

SynCut samples up to 64 frames across each source to estimate color differences and locate large visual changes. FFmpeg detects quiet sections. When enabled, Groq transcribes speech and runs story and caption requests in parallel. The local planner maps the retained phrases and visual changes to the shortened timeline. Animated graphics and synthesized taps or sweeps appear on separate editable tracks. Without speech analysis, the graphics use focus accents and any opening title you provide. With speech analysis, they can include title and phrase overlays. Motion graphics mode can render a HyperFrames title for clips at least 2.5 seconds long. Rendering can take time. If the renderer fails, a locally animated text overlay takes its place.

The progress message shows the current stage. The editor checks duration, caption timing and generated media before applying a single undoable edit. A summary counts cuts, captions, graphics and sounds. Mixed timelines, independent tracks and pre-trimmed originals are excluded from rebuilding. Existing drafts created by this version can be rebuilt if their original source is still available and their generated tracks are unlocked.

Styles, reference filenames, small thumbnails and measurements stay in this browser across projects. Clearing site data removes them. Reference files stay outside your timeline and are never sent to Groq. Audio-only imports stay in the library unless dropped on a music track.

For videos up to five minutes and 1 GiB, FFmpeg checks pauses. Groq can protect pauses and add timed captions where the caption track is available. Enable **Cut suggested fillers and repeats** to apply proposed speech cuts automatically. If Groq fails, SynCut tries local trimming. Silent videos, larger files and failed audio analysis still get visual edits. Processing time depends on the files and hardware.

## Review cuts manually

1. Choose English on first launch. Upload a video with speech and a quiet pause. Select it on the Visuals track. Swarm accepts an unmodified 1× video up to five minutes long from a file up to 1 GiB. Cut before adding transitions, effects or speed changes.
2. Open **Swarm → Local cuts → Find pauses**. FFmpeg measures internal quiet gaps of at least 0.7 seconds below −36 dB and preserves 140 ms on each side. Inspect the times, jump to a cut and uncheck any pause you want to keep.
3. Check the timeline ripple setting before applying. With ripple off, other tracks can stay in place. **Apply to timeline** uses the editor's review and undo system. Use Ctrl+Z to revert. A changed project or selection requires a new analysis.
4. Type an opening line under **HyperFrames title**. Render and import a 2.5-second animated MP4 in portrait or landscape. Place the imported asset on your timeline. HyperFrames may download a browser on first use. If needed set the Chrome path in .env.
5. Use **Export video → Start export**. The timeline uses the browser's encoder. MP4 availability depends on browser and hardware. WebM is also available.

## Optional Groq editing

Local cuts, manual editing and title creation require no Groq subscription or key. To enable cloud editing, create a [Groq key](https://console.groq.com/keys), copy .env.example to .env, fill in GROQ_API_KEY and restart. Keep the key private. Provider quotas and billing depend on your account.

Select **Swarm → Groq AI**, enter a brief and run. Try “Tanggalin ang paulit-ulit na salita. Iwan ang pause bago ang punchline.”

- The browser sends the source file to the local Node process. FFmpeg extracts the selected interval’s audio and discards source metadata, including location tags and chapter information, before upload. Groq receives audio for multilingual Whisper transcription, then the brief and indexed transcript for two parallel editors. The story editor also receives silence times. SynCut's Swarm does not send video frames to Groq.
- Story suggests internal filler cuts and a title. Caption groups words without translating. The local reviewer rejects invalid indices and overlapping proposals. Speech cuts start unchecked. New captions require an empty unlocked caption track. The preview counts existing captions that will move, disappear or stay fixed. Retained word highlights follow the edited timeline.
- The server holds up to eight transcripts in memory for reuse until restart. Temporary working files are removed after each job. On rate limits wait and retry or switch to Local cuts. Other optional upstream plugins may have separate network and billing requirements.

## Scope and testing

This is an early desktop-browser build. The AI uses speech and silence. Local frame comparisons detect changes in appearance, with no semantic understanding of scenes. SynCut cannot yet reorder a story, guarantee an exact duration or run a local LLM. HyperFrames currently creates title clips. Captions are native editor cues. See [the longer-term plan](PLAN.md).

Run `npm test` after building for timing, caption retiming, metadata stripping, media bounds, mock Groq requests and transcript reuse. Linux Chromium smoke testing covered import, pause removal, undo, MP4 export, simulated caption placement, rebuilding a current clip, layered effects and HyperFrames title rendering. Windows and live Groq requests still need validation.

The build fetches [Timeline Studio at 1944e26](https://github.com/MartinDelophy/ai-video-editor/tree/1944e269faa7172670533228fbc6d06d652a23b0) into .studio, applies SynCut's React integration and builds static assets. Keep edits in src and setup.mjs because .studio is generated. See [upstream MIT notice](TIMELINE-STUDIO-LICENSE.txt) and [model terms](https://github.com/MartinDelophy/ai-video-editor/blob/1944e269faa7172670533228fbc6d06d652a23b0/MODEL_LICENSES.md).
