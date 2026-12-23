# AgentSplice

**Show the failing test, the fix and the green run in one short replay.**

[**Open the editor**](https://haixia-sketch.github.io/AgentSplice/) · [Download the offline editor](https://github.com/haixia-sketch/AgentSplice/releases/latest/download/AgentSplice.html) · [Download a playable example](https://github.com/haixia-sketch/AgentSplice/releases/latest/download/AgentSplice-example.html) · [简体中文](README.zh-CN.md)

![Select a failure, trim the session and inspect export choices in AgentSplice](docs/walkthrough.gif)

The demo shows a fictional debugging session. The rich export in this recording uses public sample text.

## Try it in 30 seconds

1. Open the editor. Click **1 failure**, then **Auto highlights**. The timeline shrinks from 10 clips to 7.
2. Click a clip or scrub the timeline. Use the checkboxes to adjust your cut. Press **Space** to play and **← / →** to step.
3. Select **Export reel**. Save an interactive HTML replay that opens offline, or record a silent 1280 × 720 WebM for an issue or a pull request.

A log stays in the tab. The editor and the exported viewer use browser APIs, with no account, backend or model keys. For sensitive work, download the editor first, disconnect, then open it locally.

## Choose what leaves the tab

| Export mode | Event data in the file |
| --- | --- |
| **Event types only** (default) | A sequence of labels such as request, edit, failure or pass. No messages, paths, original dates or captions. |
| **My captions** | Event types plus your own summaries. Add them through the expand button beside the preview. |
| **Include source text** | The selected titles, details and paths. These may contain private messages, credentials and code. |

The eye and lock control only the local preview. **Inspect exact event data** shows the selected payload before export. The saved HTML contains the full payload even where the canvas abbreviates long lines. Review it before sharing. The order and number of events can themselves be sensitive.

## Import a session

Drag in one file. The examples are synthetic and safe to modify.

- **Codex** · [sample JSONL](examples/codex.jsonl) · Look under `~/.codex/sessions/`. Reads common message, tool call, result and fallback event records.
- **Claude Code** · [sample JSONL](examples/claude.jsonl) · Look under `~/.claude/projects/`. Reads visible user and assistant text and tool blocks. Tool results are paired by ID.
- **Other tools** · Export a JSON array or JSONL with one object per clip. Time is optional, in milliseconds or ISO 8601. Kinds include `ask`, `say`, `read`, `edit`, `tool`, `run`, `pass` and `fail`.

```json
[
  {"kind":"ask","detail":"Keep the last frame visible.","time":0},
  {"kind":"fail","title":"Reproduce","detail":"Expected C, got undefined","time":1000},
  {"kind":"edit","path":"src/player.ts","detail":"- frames[i]\n+ frames[Math.min(i, frames.length - 1)]","time":2000},
  {"kind":"pass","detail":"6 passed","time":3000}
]
```

Import works on a best-effort basis. Unknown records, hidden reasoning and unsupported content blocks are skipped. Commands never run. Exit statuses and highlight choices are estimates. One clip can represent a call plus its output. A clip duration controls playback independently of the original time. Messages are shortened to 2,400 characters, titles to 160 and paths to 300. Limits are 32 MiB, 50,000 records and 5,000 clips. Reloading clears this tab's edits.

WebM requires canvas recording and MediaRecorder support. Keep the tab visible and the cut under or at three minutes. Use HTML for longer sessions or unsupported browsers. Test on your target browser before presenting.

## Develop

Open `web/index.html` directly. Run the following with Node 22+ to test the parser and build one portable file. No dependencies to install.

```sh
node --test tests/core.test.cjs
node build.cjs
```

The output is `dist/AgentSplice.html`. To report a format mismatch, please attach only a small invented log that reproduces it. Keep real transcripts and secrets private.

[MIT license](LICENSE) · [Editor screenshot](docs/editor.png)
