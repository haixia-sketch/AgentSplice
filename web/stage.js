'use strict'
// This renderer is also embedded in exported replays. No network, fonts or app state.
function drawFrame(canvas, rows, index, phase, zh) {
  const g = canvas.getContext('2d'),
    w = 1280,
    h = 720
  g.setTransform(canvas.width / w, 0, 0, canvas.height / h, 0, 0)
  const pick = (en, cn) => (zh ? cn : en),
    mono = 'Consolas, "Courier New", monospace',
    ui = '"Segoe UI", Arial, "Microsoft YaHei", sans-serif'
  const types = {
    unknown: [pick('Unknown result', '结果未知'), '#efd294', pick('Check the test output', '请核对测试结果')],
    ask: [pick('User request', '用户提问'), '#92c9fc', pick('A task is submitted', '收到新的任务')],
    say: [pick('Agent message', '助手回复'), '#b9a6ff', pick('The assistant responds', '助手给出回复')],
    read: [pick('Inspection', '读取检查'), '#65d8d7', pick('Inspecting the workspace', '查看工作区内容')],
    edit: [pick('Code edit', '修改代码'), '#bcf879', pick('Editing project files', '编辑项目文件')],
    run: [pick('Command', '运行命令'), '#f6c478', pick('Running a command', '执行一条命令')],
    tool: [pick('Tool call', '调用工具'), '#8eddd5', pick('Calling a tool', '调用工具处理任务')],
    fail: [
      pick('Failed call', '执行失败'),
      '#ff947f',
      pick('A command or tool failed', '命令或工具执行失败'),
    ],
    pass: [pick('Successful run', '执行成功'), '#70e6ac', pick('A command succeeded', '命令执行成功')],
  }
  const row = rows[index] || {},
    [label, accent, summary] = types[row.kind] || types.tool
  const rect = (x, y, W, H, r, c, stroke) => {
    g.beginPath()
    g.roundRect(x, y, W, H, r)
    g.fillStyle = c
    g.fill()
    if (stroke) {
      g.strokeStyle = stroke
      g.lineWidth = 1.6
      g.stroke()
    }
  }
  const text = (s, x, y, size, color, bold = 500, font = ui, max = 1200, align = 'left') => {
    g.fillStyle = color
    g.font = bold + ' ' + size + 'px ' + font
    g.textAlign = align
    let v = String(s)
    if (g.measureText(v).width > max) {
      let l = 0,
        r = v.length
      while (r - l > 1) {
        const mid = (l + r) >> 1
        if (g.measureText(v.slice(0, mid) + '…').width > max) r = mid
        else l = mid
      }
      v = v.slice(0, l) + '…'
    }
    g.fillText(v, x, y)
  }
  const grad = g.createLinearGradient(0, 0, w, h)
  grad.addColorStop(0, '#102d30')
  grad.addColorStop(0.54, '#153637')
  grad.addColorStop(1, '#294741')
  g.fillStyle = grad
  g.fillRect(0, 0, w, h)
  const glow = g.createRadialGradient(1020, 500, 80, 1020, 500, 800)
  glow.addColorStop(0, accent + '45')
  glow.addColorStop(1, accent + '00')
  g.fillStyle = glow
  g.fillRect(0, 0, w, h)
  g.fillStyle = '#cdffeb26'
  for (let x = 18; x < w; x += 28) for (let y = 18; y < h; y += 28) g.fillRect(x, y, 2, 2)
  g.lineWidth = 1.3
  g.strokeStyle = accent + '30'
  for (let i = 0; i < 21; i++) {
    const d = i * 15
    g.beginPath()
    g.moveTo(530 + d, 745)
    g.bezierCurveTo(1230 + d, 472 + Math.sin(phase * 1.6) * 16, 680 + d, 96, 1370 + d, -4)
    g.stroke()
  }
  const p = Math.max(0, Math.min(1, phase))
  g.save()
  g.translate(0, Math.max(0, 1 - p * 7) ** 3 * 24)
  g.shadowColor = '#030d0d70'
  g.shadowBlur = 52
  g.shadowOffsetY = 25
  rect(88, 76, 1104, 566, 26, '#111819')
  g.shadowBlur = 0
  g.shadowOffsetY = 0
  rect(88, 76, 1104, 566, 26, '#111819', '#defbea34')
  for (let j = 0; j < 3; j++) rect(127 + 26 * j, 111, 14, 14, 7, ['#ff8e80', '#f3c367', '#6bd7a1'][j])
  text(
    row.path ||
      (row.kind === 'edit' ? 'diff' : row.kind === 'ask' || row.kind === 'say' ? 'conversation' : 'terminal'),
    225,
    126,
    24,
    '#b7cec9',
    500,
    mono,
    620,
  )
  rect(911, 96, 247, 45, 22, accent + '14')
  rect(936, 114, 10, 10, 5, accent)
  text(label, 964, 126, 22, accent, 600, ui, 184)
  rect(89, 161, 1102, 1, 0, '#ffffff1e')
  const code = row.detail
  if (!code) {
    const pad = (v) => String(v).padStart(2, '0')
    text(
      pick('EVENT', '步骤') + '  ' + pad(index + 1) + ' / ' + pad(rows.length),
      142,
      270,
      26,
      accent,
      600,
      mono,
    )
    text(summary, 140, 374, 64, '#f2f7f5', 650, ui, 980)
    text(pick('Content hidden · Event types only', '已隐藏内容 · 仅显示事件类型'), 143, 440, 28, '#9eb7b1')
    let start = Math.max(0, Math.min(index - 7, rows.length - 20))
    const seq = rows.slice(start, start + 20)
    seq.forEach((r, i) => {
      const a = types[r.kind] || types.tool
      const active = i + start === index
      rect(
        144 + i * 50,
        546 - (active ? 16 : 0),
        36,
        active ? 48 : 32,
        8,
        a[1] + (active ? 'ff' : i + start < index ? 'a0' : '45'),
      )
    })
  } else if (row.kind === 'ask' || row.kind === 'say') {
    text(label.toUpperCase(), 143, 244, 24, accent, 700, mono)
    const sz = code.length > 120 ? 33 : 45
    g.font = '600 ' + sz + 'px ' + ui
    const lines = []
    let line = ''
    for (const ch of code) {
      if (ch === '\n' || g.measureText(line + ch).width > 974) {
        lines.push(line)
        line = ''
      }
      if (ch !== '\n') line += ch
      if (lines.length > 8) break
    }
    lines.push(line)
    const count = Math.floor(310 / (sz * 1.36))
    lines
      .slice(0, count)
      .forEach((s, i) =>
        text(
          s + (i === count - 1 && lines.length > count ? '…' : ''),
          142,
          327 + i * sz * 1.36,
          sz,
          '#ecf4f2',
          600,
          ui,
          976,
        ),
      )
  } else {
    const all = code.replace(/\t/g, '  ').split('\n')
    const lim = 10
    const visible = all.length > lim ? [...all.slice(0, lim - 3), '⋯', ...all.slice(-2)] : all
    const top = 220 + Math.min(90, (lim - visible.length) * 12)
    const step = 40
    for (const [i, s] of visible.entries()) {
      const y = top + i * step
      const plus = /^\+(?!\+\+)/.test(s),
        minus = /^-(?!--)/.test(s),
        note = /^(@@|\*\*\*|\/\/|⋯)/.test(s.trim())
      const err = /^\s*(?:error|fail|✗|×)/i.test(s),
        success = /^\s*(?:pass|ok\b|✓|✔)/i.test(s)
      if (plus || minus) rect(108, y - 30, 1063, 39, 6, plus ? '#19382d' : '#402926')
      text(String(i + 1).padStart(2, '0'), 126, y, 22, '#607573', 500, mono)
      const ink =
        plus || success
          ? '#8be5a6'
          : minus || err
            ? '#ffa494'
            : note
              ? '#829c9b'
              : s.startsWith('$')
                ? '#bad6fa'
                : '#d6e3df'
      text(s, 191, y, 26, ink, 500, mono, 952)
    }
  }
  g.restore()
  text('AGENT SPLICE', 91, 689, 18, '#e3fff0c0', 700, mono, 240)
  const span = 760
  rect(260, 680, span, 4, 2, '#effffa29')
  rect(260, 680, Math.min(span, Math.max(2, ((index + p) * span) / rows.length)), 4, 2, accent)
  text(
    String(index + 1).padStart(2, '0') + ' / ' + String(rows.length).padStart(2, '0'),
    1188,
    690,
    20,
    '#effbf1',
    600,
    mono,
    160,
    'right',
  )
}
function replayReader(rows, zh, seconds) {
  const canvas = document.querySelector('canvas'),
    btn = document.getElementById('play'),
    bar = document.getElementById('bar'),
    caption = document.getElementById('caption')
  const count = rows.length
  let at = 0,
    playing = false,
    last = 0
  const update = () => {
    const i = Math.min(count - 1, Math.floor(at)),
      row = rows[i]
    drawFrame(canvas, rows, i, at - i, zh)
    caption.textContent = i + 1 + ' / ' + count + (row.title ? '   ·   ' + row.title : '')
    bar.value = at
    btn.textContent = playing ? (zh ? '暂停' : 'Pause') : zh ? '播放' : 'Play'
  }
  const frame = (time) => {
    if (!playing) return
    if (last) at += (time - last) / (seconds * 1000)
    last = time
    if (at >= count) {
      at = count
      playing = false
    }
    update()
    if (playing) requestAnimationFrame(frame)
  }
  function play() {
    if (at >= count) at = 0
    playing = !playing
    last = 0
    update()
    if (playing) requestAnimationFrame(frame)
  }
  function seek(value) {
    at = Math.max(0, Math.min(count, value))
    last = 0
    update()
  }
  bar.max = count
  bar.oninput = () => seek(Number(bar.value))
  btn.onclick = play
  document.getElementById('prev').onclick = () => seek(Math.min(count - 1, Math.floor(at)) - 1)
  document.getElementById('next').onclick = () => seek(Math.min(count - 1, Math.floor(at) + 1))
  canvas.onclick = play
  window.onkeydown = (e) => {
    if (e.key === ' ' && e.target.tagName !== 'BUTTON') {
      e.preventDefault()
      play()
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault()
      document.getElementById('prev').click()
    } else if (e.key === 'ArrowRight') {
      e.preventDefault()
      document.getElementById('next').click()
    }
  }
  update()
}
function replayHTML(rows, zh = false, seconds = 3) {
  const payload = JSON.stringify(rows)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
  const duration = [1, 1.5, 2, 3, 4, 5].includes(seconds) ? seconds : 3
  return `<!doctype html><html lang="${zh ? 'zh-CN' : 'en'}"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none';script-src 'unsafe-inline';style-src 'unsafe-inline';base-uri 'none';form-action 'none'">
  <title>AgentSplice · Replay</title><style>*{box-sizing:border-box}body{margin:0;padding:3vw;background:#101415;color:#f5fff6;font:16px system-ui;display:grid;min-height:100dvh;place-items:center}main{width:min(94vw,115vh,1200px)}canvas{display:block;width:100%;border-radius:16px;cursor:pointer}header,footer{display:flex;align-items:center;gap:10px;padding:16px 0}b{color:#bbf68d}button{font:inherit;padding:9px 16px;color:inherit;border:1px solid #36403f;background:#1d2524;border-radius:9px;cursor:pointer}#play{color:#112511;background:#bcf879}#bar{flex:1;accent-color:#bcf879;min-width:0}span{overflow:hidden;white-space:nowrap;text-overflow:ellipsis}</style>
  <main><header><b>AgentSplice</b><span id="caption"></span></header><canvas width="1280" height="720"></canvas><footer><button id="prev">←</button><button id="play"></button><button id="next">→</button><input id="bar" aria-label="Seek" type="range" min="0" step=".002"></footer></main><script>${drawFrame.toString()}\n(${replayReader.toString()})(${payload},${Boolean(zh)},${duration})<\/script></html>`
}
if (typeof module !== 'undefined') module.exports = { replayHTML, drawFrame }
