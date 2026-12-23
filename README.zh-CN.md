# AgentSplice

**把编程会话剪成一段回放，直接展示测试怎么失败、代码怎么改、最后怎样通过。**

[**在线体验**](https://haixia-sketch.github.io/AgentSplice/) · [下载离线编辑器](https://github.com/haixia-sketch/AgentSplice/releases/latest/download/AgentSplice.html) · [下载可播放示例](https://github.com/haixia-sketch/AgentSplice/releases/latest/download/AgentSplice-example.html) · [English](README.md)

![示例会话中的代码改动及时间线](docs/editor-zh.png)

## 先试 30 秒

1. 点击顶部的 **1 次失败**，再点 **自动精选**。内置的虚构会话会从 10 个事件缩到 7 个。
2. 拖动时间线或点击列表定位，勾选想保留的事件。空格播放，左右方向键逐步查看。
3. 点击 **导出回放**，可保存单文件 HTML，或录制一段 1280 × 720 的无声 WebM。HTML 可以离线打开，带播放、暂停和定位控件。

## 分享前先看导出内容

| 模式 | 文件包含什么 |
| --- | --- |
| 只含事件类型，默认选中 | 提问、编辑、失败、成功等类型及顺序。省去原文、路径、原始时间和手写字幕。 |
| 我的字幕 | 事件类型以及你自己撰写的简短说明。点击预览旁的展开按钮添加字幕。 |
| 包含日志原文 | 所选事件的标题、详情和路径，可能带有代码、私人消息和密钥。 |

点击锁或眼睛只能控制本机预览。导出前请展开 **查看实际导出的事件数据** 核实。即使画面只显示半行文字，HTML 内仍会保存所选字段的完整导出值。事件数量和顺序本身也可能敏感。导入文件只在当前页面处理。涉及隐私时建议先下载离线编辑器，断网后打开。

## 支持哪些日志

每次拖入一个文件。仓库中的示例均为虚构数据。

- **Codex** 的 [JSONL 示例](examples/codex.jsonl)。常见目录为 `~/.codex/sessions/`。
- **Claude Code** 的 [JSONL 示例](examples/claude.jsonl)。常见目录为 `~/.claude/projects/`。
- **自定义格式** 可以是 JSON 数组或逐行 JSON。每条记录使用 `kind` 表示类型，可附加 `title`、`detail`、`path` 及毫秒或 ISO 时间 `time`。支持 `ask`、`say`、`read`、`edit`、`tool`、`run`、`pass`、`fail`。完整例子见[英文说明](README.md)。

日志中的命令不会执行。解析依据常见记录格式，工具结果按 ID 配对，隐藏推理和不支持的内容块会跳过。成功、失败及精选结果需人工核对。每个片段按设置的秒数播放。单文件上限 32 MiB、5 万条记录、5000 个片段，标题最多 160 字符、详情 2400、路径 300。刷新页面会丢失编辑状态。

视频录制需要浏览器支持 MediaRecorder 及画布录制。单段最长 3 分钟，录制时请保持页面可见。较长回放可导出 HTML。

## 运行测试和构建

直接打开 `web/index.html` 即可使用。安装 Node 22 或更新版后执行下面两条命令，无需安装其他依赖。

```sh
node --test tests/core.test.cjs
node build.cjs
```

离线编辑器生成在 `dist/AgentSplice.html`。反馈兼容问题时请只附能复现问题的虚构片段，切勿上传真实会话和密钥。

[MIT 许可证](LICENSE) · [操作动图](docs/walkthrough.gif)
