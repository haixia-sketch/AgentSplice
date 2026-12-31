# AgentSplice

**Turn a long coding session into a Markdown timeline or a short replay for your pull request.**

Keep the failing test, the patch and the passing run. Auto highlights picks at most 12 clips, or up to 36 seconds at the default speed.

[**Open the editor**](https://haixia-sketch.github.io/AgentSplice/) · [Download the offline editor](https://github.com/haixia-sketch/AgentSplice/releases/latest/download/AgentSplice.html) · [Download a playable example](https://github.com/haixia-sketch/AgentSplice/releases/latest/download/AgentSplice-example.html) · [简体中文](README.zh-CN.md)

![Select a failure, trim the session and inspect export choices in AgentSplice](docs/walkthrough.gif)

The demo uses a fictional debugging session. Compare the technical summary with the default event list before saving.

## Try it in 30 seconds

1. Open the editor. Click **1 failure**, then **Auto highlights**. The timeline shrinks from 10 clips to 7.
2. Click a clip or scrub the timeline. Use the checkboxes to adjust your cut. Press **Space** to play and **← / →** to step.
3. Open **PR timeline** to copy a Markdown table, or use **Export reel** to save an offline HTML replay or record a silent 1280 × 720 WebM.

A log stays in the tab. The editor and the exported viewer use browser APIs, with no account, backend or model keys. For sensitive work, download the editor first, disconnect, then open it locally.

## Paste a timeline into a pull request

Open **PR timeline** after selecting clips. The table starts with event types in playback order. Steps are numbered within the selection. Consecutive identical rows share a step range. You can add **Technical labels** such as `npm test` or `.ts` and **My captions** written in clip details. Review these optional fields and tick the confirmation box before copying.

![Preview of seven selected clips with technical labels](docs/timeline.png)

Choose **Markdown** to inspect the exact text. **Copy Markdown** puts it on the clipboard, or selects it for manual copying if the browser blocks access. **Save .md** downloads the same text. Long selections keep all steps. Use **Auto highlights** for a shorter table.

The table always omits the source transcript, original filenames, paths, arguments and timestamps. If you write sensitive details into a caption, they may still appear. Known matches are automatically masked in this export. Caption lines are joined and punctuation is escaped for Markdown. Check the preview for missed secrets and verify any inferred status against the original log.

## Choose what leaves the tab in a replay

| Export mode | Event data in the file |
| --- | --- |
| **Event types only** (default) | A sequence of labels such as request, edit, failure or pass. No messages, paths, original dates or captions. |
| **Technical summary** | Each clip shows its event type and, when recognized, a command label or file extension. Command arguments and filenames are omitted. |
| **My captions** | Event types plus your own summaries. Add them through the expand button beside the preview. |
| **Include source text** | The selected titles, details and paths. These may contain private messages, credentials and code. |

The eye and lock control only the local preview. **Inspect exact event data** shows the selected payload before export. The saved HTML contains the full payload even where the canvas abbreviates long lines. Review it before sharing. The order and number of events can themselves be sensitive.

For text and captions, an optional local check flags some key patterns, email addresses and home folders. **Mask matches** changes this export only. It can miss sensitive information, including custom tokens, project names and other parts of paths. Inspect the payload even when it reports zero matches.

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

Test status is inferred from the log. The editor looks for complete summary lines such as `Tests: 6 passed, 6 total`. Words like “2 errors” inside a passing test name are ignored. A nonzero exit code or explicit failure count overrides a successful shell status. A pipeline without a clear result gets an **Unknown** label. An exact retry can stay in the cut with that label. Runner detection is approximate, especially with truncated logs or custom reporters. Check the original output before citing a result.

The parser recognizes a subset of session records. Its exclusions include [Codex instruction headers](https://github.com/openai/codex/issues/29535), [Claude Code sidechains and summaries](https://github.com/anthropics/claude-code/issues/16944) and [common runtime wrappers](https://github.com/Ann-Diana/codex-claude-code-chat-exporter/blob/main/docs/claude-code-source.md). A successful shell command only becomes a pass when it resembles a supported test, build or check. Highlight selection prefers the same command after a failure, then a related check. Long output keeps the beginning, a matching error line when available and the end.

Open `web/index.html` directly. Run the following with Node 22+ to test the parser and build one portable file. No dependencies to install.

```sh
node --test tests/core.test.cjs
node build.cjs
```

The output is `dist/AgentSplice.html`. To report a format mismatch, please attach only a small invented log that reproduces it. Keep real transcripts and secrets private.

[MIT license](LICENSE) · [Editor screenshot](docs/editor.png)
