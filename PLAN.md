# SynCut

**Planning stage** · A local video editor where a team of AI agents turns a brief into a rough cut you can keep editing.

> “Gawin mong 45-second Reel. Unahin ’yung punchline, tanggalin ang dead air, pero iwan ang pause bago ang reveal. Lagyan ng Taglish captions.”

## First experience

Import footage, optionally add a separate voiceover or script, and enter a brief. Review a draft beside the original. Click a proposed change to hear the cut in context. Keep the opening, reject a zoom, fix a word, then ask for a tighter ending. Locked clips and manually corrected captions survive the next pass. Export only when ready.

Start with a Windows-friendly local browser app and a loopback Node service. Put media on the left, a vertical or landscape preview in the center, chat and proposed changes on the right, and a resizable multitrack timeline below. Support manual editing without a Groq key. Desktop packaging can follow the first working export.

## Which editor to build on

| Candidate | What we can reuse | Main tradeoff |
| --- | --- | --- |
| [Timeline Studio](https://github.com/MartinDelophy/ai-video-editor) · MIT | Multitrack browser editor, editable project files, revision checks and predicted diffs | Prove the open browser project and file-based agent commands can stay in sync. |
| [OpenChatCut](https://github.com/0xsline/OpenChatCut) · AGPL-3.0 | Conversational editing, transcript tools and desktop workflow | Existing Remotion pipeline adds integration work. Review AGPL terms before reuse. |
| [clawnify/OpenCut](https://github.com/clawnify/OpenCut) · MIT | HyperFrames composition and scrubbing | More work to establish the transcript and command workflow. |

**Recommendation** — prototype on Timeline Studio. Record the upstream commit, retain its [MIT notice](https://github.com/MartinDelophy/ai-video-editor/blob/main/LICENSE), and audit optional model licenses before bundling. No upstream code has been imported. If the browser bridge fails, test the same trim and undo flow in OpenChatCut before committing to a port.

## How the swarm edits

One coordinator owns a draft. Specialists return typed proposals against a fixed project revision. They can share one Groq model with separate instructions and budgets.

1. **Director** reads the brief and project inventory. Record the target length, aspect ratio, protected moments, selected range and locked tracks.
2. **Story editor and audio editor** work in parallel. One ranks hooks and complete thoughts with source word IDs. The other measures silence and flags clipped speech or intentional pauses. Keep uncertain cuts for review.
3. **Coordinator** resolves overlaps. Locks take priority, then explicit instructions, then suggestions. Preserve linked audio and video. Build a source-to-output time map for every retained interval, including reordered clips.
4. **Caption and motion agents** work in parallel on the resolved cut. Group words into readable two-line phrases, preserve code-switching, and propose restrained titles or emphasis. Keep speaker labels editable. Leave unknown speakers unassigned. A narrator line must never trigger character animation.
5. **Reviewer** checks bounds, overlaps, target duration, caption placement and sync. Report unresolved conflicts. Allow one repair pass, then return the valid draft with warnings.

Show agent progress, cancellation and estimated request usage. Cache transcripts by media hash and settings. Rerunning captions should reuse the cuts and transcript. On timeout or rate limit, preserve the last valid draft and offer retry for just the failed step.

## Integration design

- **[Groq speech](https://console.groq.com/docs/speech-to-text)** — send extracted audio for multilingual transcription with verbose JSON and word plus segment timestamps. Offset and deduplicate overlapping chunks. Benchmark Filipino and Taglish names against a hand-checked transcript. Use [structured outputs](https://console.groq.com/docs/structured-outputs) on a supported model for proposals and validate every response locally.
- **[FFmpeg](https://ffmpeg.org/ffmpeg-filters.html) and ffprobe** — inspect streams, generate proxies and waveforms, detect silence, extract speech audio, mix levels and encode the final H.264/AAC MP4. Detect silence on dialogue before adding music. Keep original media untouched.
- **[HyperFrames](https://github.com/heygen-com/hyperframes)** — render approved HTML/CSS motion templates for titles, highlighted captions and lower thirds. Store template ID, editable text, style and timing in the project. Test transparent overlays against a known background before adopting that path. If alpha fails, render the picture with graphics together, then mux the audio with FFmpeg.
- **[Editor command contract](https://github.com/MartinDelophy/ai-video-editor/blob/main/skills/edit-timeline-studio/references/command-contract.md)** — snapshot current state, map proposals to supported commands and run `project.diff`. Preview a separate draft. On acceptance recheck `baseRevision`, then use `project.run` on a copy and load it as one undoable change. Replan stale drafts. Deduplicate operation IDs. Keep the timeline authoritative for preview and export.
- **Privacy and control** — disclose the audio, transcript and brief sent to Groq before enabling cloud processing. Keep video local by default. Store credentials outside browser bundles, logs and Git. The local service resolves asset IDs and accepts only validated operations. Agents cannot supply shell commands, paths or executable templates.

## Build order and release checks

| Stage | Demonstration | Pass condition |
| --- | --- | --- |
| 1 · Editor bridge | Import two clips, propose a trim, preview, apply, undo and reopen. | Undo restores original timing. A manual trim made during planning invalidates the draft. |
| 2 · First AI cut | Turn a 90-second Taglish talking-head clip into a 45-second vertical draft with a protected pause. | Within two seconds of target or explain the conflict. No cut through a spoken word. A rejected cut stays out on retry. |
| 3 · Captions and motion | Reorder the hook, correct a name, add word highlights and a title. | Corrected text survives regeneration. Check first, middle and last cues against mapped timestamps within one frame at 30 fps. |
| 4 · Export | Render 1080 × 1920 and 1920 × 1080 from the same project. | Probe dimensions, audio and duration. Compare sampled preview and export frames for crop, fonts and timing. Reopen and edit after export. |
| 5 · Resilience | Cancel a job, simulate a Groq limit and reopen a project with missing footage. | Preserve edits, relink media and resume without duplicate operations. |

Start with speech-led footage. Automated visual B-roll selection, face tracking, generated media and an installer can wait until the first export passes. Test on real footage before claiming Taglish accuracy or render speed.
