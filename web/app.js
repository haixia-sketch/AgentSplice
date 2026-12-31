'use strict'
const $ = (q) => document.querySelector(q)
const root = $('#root'),
  modal = $('#dialog')
let zh = navigator.language.toLowerCase().startsWith('zh')
const t = (a, b) => (zh ? b : a)
const esc = (v) =>
  String(v ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  )
const glyphs = {
  unknown: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M9 9a3 3 0 0 1 6 0c0 2-3 2-3 5m0 3v.1',
  open: 'M3 7V5h6l3 3h9v4M3 7v12h16l3-8H6l-3 8',
  down: 'M12 3v12m-5-5 5 5 5-5M3 15v5h18v-5',
  info: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 11v6m0-10v.4',
  play: 'M6 4v16l14-8z',
  pause: 'M8 5v14m8-14v14',
  prev: 'M5 5v14M19 5 8 12l11 7z',
  next: 'M19 5v14M5 5l11 7-11 7z',
  arrow: 'm5 12 14 0m-6-6 6 6-6 6',
  expand: 'M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5',
  eye: 'M2 12Q12-3 22 12 12 27 2 12M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  lock: 'M5 10h14v11H5zM8 10V7a4 4 0 1 1 8 0v3M12 14v3',
  ask: 'M4 4h16v13H9l-5 4zM8 9h8M8 13h5',
  say: 'm12 2 2.5 7.5L22 12l-7.5 2.5L12 22l-2.5-7.5L2 12l7.5-2.5z',
  read: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0m-2 5 6 6',
  edit: 'm4 16 12-12 4 4L8 20H4zM13 7l4 4',
  pass: 'M4 12l5 5L20 6',
  fail: 'M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0M12 8v5m0 3v.1',
  run: 'm4 6 6 6-6 6M12 18h8',
  tool: 'M5 5h14v14H5zM9 9h6v6H9z',
  cut: 'm9 9 12 11M9 15 21 4M9 7a3 3 0 1 1-6 0 3 3 0 1 1 6 0m0 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  close: 'm5 5 14 14M19 5 5 19',
  menu: 'M8 5h13M8 12h13M8 19h13M3 5h.5M3 12h.5M3 19h.5',
  clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 6v6l4 3',
  reset: 'M4 12a8 8 0 1 1 1 4M4 5v7h7',
  film: 'M3 4h18v16H3zM7 4v16M17 4v16M3 9h4m10 0h4M3 15h4m10 0h4',
  source: 'M8 6l-6 6 6 6M16 6l6 6-6 6M14 3l-4 18',
  pull: 'M6 8a2.5 2.5 0 1 1 0-5 2.5 2.5 0 1 1 0 5M6 8v8m0 5a2.5 2.5 0 1 1 0-5 2.5 2.5 0 1 1 0 5M18 21a2.5 2.5 0 1 1 0-5 2.5 2.5 0 1 1 0 5M18 16V9a3 3 0 0 0-3-3h-3m3-3-3 3 3 3',
  copy: 'M9 8h10a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2M16 5V3H3v13h1',
  bookmark: 'M6 3h12v18l-6-4-6 4z',
}
const icon = (key, size = 17) =>
  `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" stroke-width="${key === 'pause' ? 4 : 1.8}" stroke-linecap="round" stroke-linejoin="round" fill="${key === 'play' ? 'currentColor' : 'none'}" stroke="currentColor"><path d="${glyphs[key]}"/></svg>`
const btn = (a, key, label, style = '') =>
  `<button type="button" data-a="${a}" class="${style}" title="${esc(label)}" aria-label="${esc(label)}">${icon(key, style.includes('big') ? 21 : 17)}${style.includes('solo') ? '' : `<span>${esc(label)}</span>`}` +
  '</button>'
const labels = () => ({
  unknown: t('Unknown', '结果未知'),
  ask: t('Request', '提问'),
  say: t('Reply', '回复'),
  read: t('Inspect', '检查'),
  edit: t('Edit', '编辑'),
  run: t('Shell', '命令'),
  tool: t('Tool', '工具'),
  pass: t('Passed', '成功'),
  fail: t('Failed', '失败'),
})
const kindColor = {
  unknown: '#efd294',
  ask: '#8fbaff',
  say: '#b2a0ff',
  read: '#68c6d3',
  edit: '#baf685',
  fail: '#ff907d',
  pass: '#63d8b4',
  run: '#efc481',
  tool: '#cacbd0',
}
let demo = true,
  session,
  selected,
  indices,
  cutRows,
  active = 0,
  phase = 0,
  playing = false,
  step = 3,
  mask = false
let raf,
  previous = 0,
  timer,
  filter = '',
  search = '',
  exporting = false,
  stopVideo = false
const pad = (n) => String(n).padStart(2, '0')
function sample() {
  session = Splice.decode(JSON.stringify(sampleData(zh)))
  demo = true
  active = 6
  selected = session.clips.map(() => true)
  search = filter = ''
  mask = false
  phase = 0
}
function compile() {
  indices = []
  selected.forEach((x, i) => {
    if (x) indices.push(i)
  })
  cutRows = Splice.cut(session.clips, selected, !mask)
  if (!selected[active]) active = indices.find((i) => i > active) ?? indices.at(-1)
}
function notify(msg) {
  const n = $('#notice')
  if (modal.open) modal.append(n)
  else document.body.append(n)
  n.hidden = false
  n.textContent = msg
  clearTimeout(timer)
  timer = setTimeout(() => (n.hidden = true), 3500)
}
function popup(title, body, foot = '') {
  pause()
  document.body.append($('#notice'))
  $('#notice').hidden = true
  modal.innerHTML = `<div class="pophead"><h2>${esc(title)}</h2>${exporting ? '' : btn('close', 'close', t('Close', '关闭'), 'solo')}</div><div class="body">${body}</div>${foot ? `<div class="popfoot">${foot}</div>` : ''}`
  if (!modal.open) modal.showModal()
}
const current = () => session.clips[active]
const category = (r) => (['ask', 'say'].includes(r.kind) ? 0 : ['edit', 'read'].includes(r.kind) ? 1 : 2)
function render() {
  pause()
  compile()
  document.documentElement.lang = zh ? 'zh-CN' : 'en'
  const r = session.clips
  const elapsed = r.filter((x) => x.offset != null).at(-1)?.offset
  const errors = r.filter((x) => x.kind === 'fail').length
  const title = demo ? t('Restore the last frame', '找回最后一帧') : t('Imported session', '导入的会话')
  root.innerHTML = `<header><div class="bar">
  <div class="logo"><svg width="34" height="34" viewBox="0 0 40 40"><rect width="40" height="40" rx="10" fill="#c0f982"/><path fill="#132112" d="M7 29 16 10h5l-9 19zm9 0 9-19 10 10z"/></svg>AgentSplice</div>
  <div class="tools">${btn('help', 'info', t('Help & samples', '帮助与示例'), 'solo')}<button data-a="language" class="tiny">${t('中文', 'EN')}</button>
  <a class="repo" href="https://github.com/haixia-sketch/AgentSplice" target="_blank" rel="noreferrer">GitHub ↗</a>
  ${btn('open', 'open', t('Import log', '导入日志'), 'outline')}${btn('pr', 'pull', t('PR timeline', 'PR 时间线'), 'accent')}${btn('export', 'down', t('Export reel', '导出回放'), 'primary')}</div></div></header>
  <main>
  <section class="heading"><div><div class="intro"><h1>${title}</h1><span class="tag">${demo ? t('Demo session', '示例会话') : esc(session.provider)}</span></div>
  <div class="subline"><span>${icon('clock', 14)} ${elapsed ? Splice.clock(elapsed) : '—'} ${t('source', '原始时长')}</span><span>${r.length} ${t('events', '个事件')}</span><span>${r.filter((x) => x.kind === 'edit').length} ${t('edits', '次编辑')}</span><button data-a="failure" ${errors ? '' : 'disabled'}>${icon('fail', 14)}${errors} ${t(errors === 1 ? 'failure' : 'failures', '次失败')}</button></div></div>
  <div class="local">${icon('lock', 14)} ${t('Local only', '仅本机处理')}</div></section>
  ${!demo ? `<div class="warn">${mask ? t('Source hidden. Use the lock to view text locally.', '原文已隐藏，点击锁形按钮在本地查看。') : t('Source visible in this tab. Use the eye to hide it.', '当前页面正在显示原文，点击眼睛隐藏。')} ${t('Exports omit source text by default.', '导出默认不含原文。')} ${session.malformed || session.trimmed ? esc(t('Malformed lines', '损坏行') + ' ' + session.malformed + ' · ' + t('over limit', '超限事件') + ' ' + session.trimmed) : ''}</div>` : ''}
  <div class="workspace">
  <section class="viewer"><canvas id="scene" width="1280" height="720" tabindex="0" aria-label="${t('Session preview', '会话预览')}"></canvas>
  <div class="controls">
  <div class="player">${btn('prev', 'prev', t('Previous', '上一步'), 'solo')}${btn('play', 'play', t('Play', '播放'), 'solo big round')}${btn('next', 'next', t('Next', '下一步'), 'solo')}</div>
  <div class="time"><b id="time"></b> <span id="duration"></span></div>
  <div class="options"><select id="speed" title="${t('Seconds per event', '每个事件停留时长')}" aria-label="${t('Seconds per event', '每个事件停留时长')}">${[1, 1.5, 2, 3, 4, 5].map((s) => `<option ${step === s ? 'selected' : ''} value="${s}">${s}${t('s / clip', ' 秒 / 步')}</option>`).join('')}</select>
    ${btn('mask', mask ? 'lock' : 'eye', mask ? t('Show text locally', '本地显示原文') : t('Hide all text', '隐藏全部原文'), 'solo')}
    ${btn('focus', 'expand', t('View details', '查看详情'), 'solo')}</div>
  </div>
  </section>
  <aside><div class="asideTitle"><h2>${icon('menu', 18)}${t('Event list', '事件列表')}</h2><small id="count"></small></div>
  <div class="find"><label>${icon('read', 16)}<input type="search" id="q" placeholder="${t('Find an event', '查找事件')}" value="${esc(search)}"></label>
  <select id="filter" aria-label="${t('Filter events', '筛选事件')}">${[['', t('All', '全部')], ...Object.entries(labels())].map(([v, k]) => `<option value="${v}" ${v === filter ? 'selected' : ''}>${k}</option>`).join('')}</select>
  </div>
  <div class="eventlist" id="events"></div>
  <div class="editTools">${btn('auto', 'cut', t('Auto highlights', '自动精选'), 'accent')}${btn('reset', 'reset', t('Select all', '全选'), 'muted')}</div></aside></div>
  <section class="timeline">
    <div class="timelineTop"><h2>${icon('film', 17)} ${t('Timeline', '时间线')}</h2><span id="len"></span><p>${t('Drag to scrub', '拖动定位')} <kbd>←</kbd><kbd>→</kbd> ${t('Step', '逐步')} <kbd>Space</kbd> ${t('Play', '播放')}</p></div>
    <div class="tracks"><div class="laneLabels"><span></span>${[t('Dialog', '对话'), t('Files', '文件'), t('Tools', '工具')].map((x, i) => `<span>${icon(['ask', 'edit', 'run'][i], 15)}${x}</span>`).join('')}</div>
    <div class="scrub"><canvas id="lanes" height="140" role="slider" aria-label="${t('Seek timeline', '定位时间线')}" tabindex="0" aria-valuemin="0"></canvas><div id="head"></div></div></div>
  </section>
  <footer><span>${t('Drop a Codex or Claude Code .jsonl file anywhere.', '可直接拖入 Codex 或 Claude Code 的 .jsonl 文件。')}</span> <button data-a="sample">${t('Load demo', '打开示例')}</button> <span>v0.2.0</span></footer>
  </main>`
  drawList()
  refresh()
  resize()
  $('#q').oninput = (e) => {
    search = e.target.value
    drawList(false)
  }
  $('#filter').onchange = (e) => {
    filter = e.target.value
    drawList(false)
  }
  $('#speed').onchange = (e) => {
    step = Number(e.target.value)
    refresh()
  }
  const lanes = $('#lanes')
  function seek(e) {
    const pos = ((e.clientX - lanes.getBoundingClientRect().x) / lanes.clientWidth) * indices.length
    jump(Math.min(indices.length - 0.00001, Math.max(0, pos)))
  }
  lanes.onpointerdown = (e) => {
    pause()
    lanes.setPointerCapture(e.pointerId)
    seek(e)
  }
  lanes.onpointermove = (e) => {
    if (lanes.hasPointerCapture(e.pointerId)) seek(e)
  }
  $('#scene').onclick = toggle
}
function drawList(focus = true) {
  const list = $('#events'),
    scroll = list.scrollTop,
    term = search.trim().toLowerCase()
  const out = []
  for (const [i, r] of session.clips.entries()) {
    if (filter && filter !== r.kind) continue
    const title = mask ? labels()[r.kind] + ' ' + pad(i + 1) : r.title || labels()[r.kind]
    if (
      term &&
      !(title + ' ' + labels()[r.kind] + (mask ? '' : ' ' + r.detail + ' ' + r.path))
        .toLowerCase()
        .includes(term)
    )
      continue
    out.push(
      `<div class="event ${i === active ? 'active' : ''} ${selected[i] ? '' : 'off'}" data-i="${i}"><button type="button" data-select="${i}" role="checkbox" aria-checked="${selected[i]}" aria-label="${t('Include event', '选入回放')} ${i + 1}">${icon('pass', 12)}</button><button class="entry" data-goto="${i}" title="${esc(title)}"><i class="kind ${r.kind}">${icon(r.kind, 16)}</i><span>${esc(title)}</span><time>${mask ? '#' + pad(i + 1) : Splice.clock(r.offset)}</time></button></div>`,
    )
  }
  list.innerHTML = out.join('') || `<p class="empty">${t('No matching events', '没有匹配的事件')}</p>`
  list.scrollTop = scroll
  if (focus) reveal()
}
function reveal() {
  $('#events .active')?.classList.remove('active')
  const item = $('[data-i="' + active + '"]')
  if (item) {
    item.classList.add('active')
    const box = $('#events')
    const y = item.offsetTop - box.scrollTop
    if (y < 0 || y + item.offsetHeight > box.clientHeight)
      box.scrollTop = item.offsetTop - box.clientHeight / 2 + item.offsetHeight / 2
  }
}
function drawLanes() {
  const canvas = $('#lanes')
  if (!canvas) return
  const w = canvas.clientWidth,
    h = canvas.clientHeight
  const dpi = Math.min(2, devicePixelRatio || 1)
  canvas.width = w * dpi
  canvas.height = h * dpi
  const g = canvas.getContext('2d')
  g.scale(dpi, dpi)
  const count = indices.length,
    span = w / count,
    track = (h - 22) / 3
  g.font = '11px Consolas,monospace'
  const ticks = Math.max(2, Math.floor(w / 104))
  for (let j = 0; j <= ticks; j++) {
    const x = (j / ticks) * (w - 1)
    g.fillStyle = '#87928f'
    g.textAlign = j === ticks ? 'right' : j === 0 ? 'left' : 'center'
    g.fillText(Splice.clock((j * count * step * 1000) / ticks), x, 11)
    g.fillStyle = '#ffffff16'
    g.fillRect(x, 18, 1, h)
  }
  for (let j = 0; j < 3; j++) {
    g.fillStyle = '#ffffff05'
    g.fillRect(0, 23 + j * track, w, track - 4)
  }
  indices.forEach((i, j) => {
    const r = session.clips[i],
      x = j * span + 1,
      y = 24 + category(r) * track,
      a = kindColor[r.kind],
      width = Math.max(0.9, span - 3)
    g.fillStyle = a + '46'
    g.strokeStyle = a + '64'
    g.lineWidth = 1
    g.beginPath()
    g.roundRect(x, y, width, track - 6, 4)
    g.fill()
    if (span > 7) g.stroke()
    g.fillStyle = a
    g.fillRect(x + 1, y + 3, Math.min(2, width), track - 12)
    if (span > 55) {
      g.font = '600 11px "Segoe UI",sans-serif'
      g.textAlign = 'left'
      g.fillText(labels()[r.kind], x + 8, y + track / 2 + 1, width - 12)
    }
  })
}
function resize() {
  drawLanes()
}
function refresh() {
  $('#count').textContent = indices.length + ' / ' + session.clips.length
  $('#duration').textContent = '/ ' + Splice.clock(indices.length * step * 1000)
  $('#len').textContent =
    indices.length + ' ' + t('clips', '个片段') + ' · ' + indices.length * step + t('s', ' 秒')
  $('#lanes').setAttribute('aria-valuemax', indices.length)
  drawLanes()
  paint()
  reveal()
}
function paint() {
  const i = indices.indexOf(active)
  drawFrame($('#scene'), cutRows, i, phase, zh)
  $('#time').textContent = Splice.clock((i + phase) * step * 1000)
  $('#head').style.left = ((i + phase) / indices.length) * 100 + '%'
  $('#lanes').setAttribute('aria-valuenow', (i + phase).toFixed(2))
}
function jump(p) {
  const i = Math.min(indices.length - 1, Math.max(0, Math.floor(p)))
  const old = active
  active = indices[i]
  phase = Math.min(1, Math.max(0, p - i))
  if (old !== active) reveal()
  paint()
}
function pause() {
  cancelAnimationFrame(raf)
  playing = false
  previous = 0
  const b = $('[data-a=play]')
  if (b) {
    b.innerHTML = icon('play', 21)
    b.title = t('Play', '播放')
    b.setAttribute('aria-label', b.title)
  }
}
function toggle() {
  if (playing) return pause()
  if (active === indices.at(-1) && phase >= 1) jump(0)
  playing = true
  const b = $('[data-a=play]')
  b.innerHTML = icon('pause', 21)
  b.title = t('Pause', '暂停')
  b.setAttribute('aria-label', b.title)
  function tick(time) {
    if (!playing) return
    if (!previous || time - previous > 33) {
      const pos = indices.indexOf(active) + phase + (previous ? (time - previous) / (step * 1000) : 0)
      previous = time
      jump(pos)
      if (pos >= indices.length) {
        pause()
        return
      }
    }
    raf = requestAnimationFrame(tick)
  }
  raf = requestAnimationFrame(tick)
}
function update(focus = true) {
  pause()
  phase = 0
  compile()
  drawList(focus)
  refresh()
}
function go(i) {
  if (i == null) return
  active = i
  selected[i] = true
  update()
}
function download(blob, name) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 30000)
}

function help() {
  popup(
    t('Turn a log into a replay', '把日志剪成回放'),
    `<h3>${t('1. Import one file', '1. 导入一个文件')}</h3>
 <p>${t('Drop a Codex or Claude Code session here, or import a JSON array. This tab reads the file locally. Large logs are limited to 32 MiB, 50,000 records and 5,000 visible clips.', '拖入 Codex 或 Claude Code 会话，也可导入 JSON 数组。仅在本页读取。上限 32 MiB、5 万条记录和 5000 个可见片段。')}</p>
 <code>~/.codex/sessions/…/*.jsonl<br>~/.claude/projects/…/*.jsonl</code>
 <h3>${t('2. Find the turning point', '2. 找到关键转折')}</h3>
 <p>${t('Jump to failures. Use Auto highlights, then check or uncheck events. Clicking an excluded row adds it back. Use the eye to reveal content in this tab. Open details to write a shareable caption.', '跳转到失败步骤，自动精选后手动勾选。点击已排除的事件会重新选入。眼睛按钮只控制本地预览。可在详情中自行撰写分享字幕。')}</p>
 <h3>${t('3. Review the export', '3. 检查导出内容')}</h3>
 <p>${t('The default shares only event types and order. Rich exports can contain private text, secrets and paths, even if the canvas shortens them. Check the export data first. Commands never run. Tool status and highlight picks are estimates.', '默认只导出事件类型和顺序。含原文的导出可能带有密钥和路径，即使预览中被截断也会完整包含所选字段。请先检查导出数据。程序不会执行命令，执行状态和精选结果仅供参考。')}</p>
 <p>${t('Use PR timeline to copy a Markdown table of your selected clips. It always leaves out the source transcript.', '点 PR 时间线可复制所选片段的 Markdown 表格。表格始终省去会话原文。')}</p>`,
    btn('sample', 'play', t('Load demo', '打开示例'), 'outline') +
      btn('open', 'open', t('Import log', '导入日志'), 'primary'),
  )
}
const noteRows = () =>
  session.clips.flatMap((r, i) =>
    selected[i] ? [r.caption ? { kind: r.kind, title: r.caption, detail: r.caption } : { kind: r.kind }] : [],
  )
function focusClip() {
  const row = current()
  popup(
    labels()[row.kind] + ' · ' + pad(active + 1),
    `${mask ? `<p>${t('Source text is hidden in the preview.', '预览已隐藏原文。')}</p>${btn('reveal', 'eye', t('Show source here', '在这里查看原文'), 'outline')}` : `<h3>${esc(row.title)}</h3><pre>${esc([row.path, row.detail].filter(Boolean).join('\n\n'))}</pre>`}
 <label class="caption">${t('My caption', '自定义字幕')}<textarea id="caption" rows="3" maxlength="160" placeholder="${t('Write a safe summary in your own words.', '写一条适合分享的简短说明。')}">${esc(row.caption)}</textarea></label><p>${t('Choose My captions to include these notes in a replay or PR timeline.', '导出回放或 PR 时间线时，勾选“我的字幕”即可包含这些说明。')}</p>`,
    btn('saveCaption', 'pass', t('Save caption', '保存字幕'), 'primary'),
  )
}
function prTimeline() {
  const hasNotes = indices.some((i) => session.clips[i].caption)
  popup(
    t('PR timeline', 'PR 时间线'),
    `<div id="pr">
    <p class="prInfo">${icon('lock', 15)}${t('Selected clips only. The transcript stays local.', '仅包含已选片段。日志原文留在本机。')}</p>
    <div class="prOptions">
      <label><input type="checkbox" id="prTech"><span>${t('Technical labels', '技术标签')}</span></label>
      <label><input type="checkbox" id="prNotes" ${hasNotes ? '' : 'disabled'}><span>${t('My captions', '我的字幕')}</span></label>
    </div>
    <small>${t('Labels show recognized commands and file extensions.', '技术标签仅显示识别出的命令类别和文件扩展名。')}
      ${hasNotes ? '' : t('Add captions in clip details.', '可在片段详情里添加字幕。')}</small>
    <div class="prBar">
      <div class="prTabs" role="group" aria-label="${t('Timeline view', '时间线视图')}">
        <button type="button" id="prPreview" aria-pressed="true">${t('Preview', '预览')}</button>
        <button type="button" id="prSource" aria-pressed="false">Markdown</button>
      </div>
      <small id="prSize"></small>
    </div>
    <div id="prTable" tabindex="0" role="region" aria-label="${t('Timeline preview', '时间线预览')}"></div>
    <textarea id="prRaw" aria-label="Markdown" readonly spellcheck="false" hidden></textarea>
    <p id="prAdvice"></p><small class="danger" id="prWarning" hidden></small>
    <label class="prConfirm" hidden><input type="checkbox" id="prConsent">${t('I reviewed this timeline and can share it.', '我已核对这份时间线，确认可以分享。')}</label>
    </div>`,
    '<div role="status" id="prStatus"></div>' +
      btn('saveMd', 'down', t('Save .md', '保存 .md'), 'outline') +
      btn('copyMd', 'copy', t('Copy Markdown', '复制 Markdown'), 'primary'),
  )
  const tech = $('#prTech'),
    notes = $('#prNotes'),
    consent = $('#prConsent'),
    table = $('#prTable'),
    raw = $('#prRaw'),
    status = $('#prStatus'),
    save = $('[data-a=saveMd]'),
    copy = $('[data-a=copyMd]')
  let result
  const needsReview = () => tech.checked || notes.checked
  const allow = () => {
    save.disabled = copy.disabled = needsReview() && !consent.checked
  }
  const view = (source) => {
    table.hidden = source
    raw.hidden = !source
    $('#prPreview').setAttribute('aria-pressed', String(!source))
    $('#prSource').setAttribute('aria-pressed', String(source))
  }
  const update = () => {
    consent.checked = false
    status.textContent = ''
    $('.prConfirm').hidden = !needsReview()
    allow()
    result = Splice.timeline(session.clips, selected, {
      zh,
      technical: tech.checked,
      captions: notes.checked,
    })
    const { heading, headers, lines, markdown, matches } = result
    raw.value = markdown
    raw.scrollTop = 0
    table.innerHTML = `<h3>${esc(heading)}</h3>
    <table><thead><tr>${headers.map((h) => `<th scope="col">${esc(h)}</th>`).join('')}</tr></thead>
    <tbody>${lines.map((r) => `<tr>
      <td>${esc(r.step)}</td><td class="${r.kind}">${icon(r.kind, 14)}${esc(r.label)}</td>
      ${tech.checked ? `<td>${r.tag ? `<code>${esc(r.tag)}</code>` : ''}</td>` : ''}
      ${notes.checked ? `<td>${esc(r.caption)}</td>` : ''}
      </tr>`).join('')}</tbody></table>`
    table.scrollTop = 0
    $('#prSize').textContent = lines.length + t(lines.length === 1 ? ' row' : ' rows', ' 行')
    $('#prAdvice').textContent = [
      lines.length > 50 ? t('Try Auto highlights for a shorter table.', '表格较长，可用自动精选缩短。') : '',
      lines.length < indices.length ? t('Ranges group adjacent matching clips.', '连续相同的片段合并显示为步骤范围。') : '',
      t('Check inferred results before posting.', '发布前请核对推断的执行结果。'),
    ].filter(Boolean).join(' ')
    $('#prWarning').hidden = !notes.checked
    $('#prWarning').textContent = t(
      `${matches} potential sensitive matches masked. Check captions for missed details.`,
      `已遮盖 ${matches} 处疑似隐私内容，字幕仍可能漏检。`,
    )
  }
  tech.onchange = notes.onchange = update
  consent.onchange = () => {
    status.textContent = ''
    allow()
  }
  $('#prPreview').onclick = () => view(false)
  $('#prSource').onclick = () => view(true)
  save.onclick = () => {
    if (needsReview() && !consent.checked) return
    download(new Blob([result.markdown], { type: 'text/markdown;charset=utf-8' }), 'AgentSplice-timeline.md')
  }
  copy.onclick = async () => {
    if (needsReview() && !consent.checked) return
    const snapshot = result
    try {
      await navigator.clipboard.writeText(snapshot.markdown)
      if (snapshot === result) status.textContent = t('Markdown copied.', '已复制 Markdown。')
    } catch {
      if (!modal.open || !raw.isConnected || snapshot !== result) return
      view(true)
      raw.focus()
      raw.select()
      status.textContent = t('Clipboard unavailable. Copy the selected text manually.', '剪贴板不可用，请手动复制选中的文字。')
    }
  }
  update()
}
let reviewed = null
function share() {
  reviewed = null
  const hasNotes = session.clips.some((r, i) => selected[i] && r.caption)
  const seconds = step * indices.length
  popup(
    t('Export reel', '导出回放'),
    `<div class="facts">1280 × 720 · ${indices.length} ${t('clips', '个片段')} · ${Splice.clock(seconds * 1000)}</div>
 <label class="mode"><input type="radio" name="mode" value="safe" checked><span><b>${t('Event types only', '只含事件类型')}</b><small>${t('No source text, timestamps, paths or captions.', '不含原文、时间戳、路径或字幕。')}</small></span></label>
 <label class="mode"><input type="radio" name="mode" value="summary"><span><b>${t('Technical summary', '技术摘要')}</b><small>${t('Event types, command labels and file extensions. No arguments or filenames.', '显示事件类型、命令标签和文件扩展名。省去参数和文件名。')}</small></span></label>
 <label class="mode"><input type="radio" name="mode" value="notes" ${hasNotes ? '' : 'disabled'}><span><b>${t('My captions', '我的字幕')}</b><small>${hasNotes ? t('Event types and your written captions only.', '仅含事件类型和你写的字幕。') : t('Add captions in event details first.', '请先在事件详情中添加字幕。')}</small></span></label>
 <label class="mode"><input type="radio" name="mode" value="text"><span><b>${t('Include source text', '包含日志原文')}</b><small>${t('May expose messages, code, paths and credentials.', '可能泄露消息、代码、路径和密钥。')}</small></span></label>
 <div id="review"></div>
 <details id="payload"><summary>${t('Inspect exact event data', '查看实际导出的事件数据')}</summary><pre id="raw"></pre></details>
 <div id="confirmWrap" hidden><label class="mode danger"><input id="consent" type="checkbox"><span>${t('I reviewed the selected text and can share it.', '我已检查选中的文字，确认可以分享。')}</span></label></div>
 <p>${t('HTML plays offline. Silent WebM records in real time. Keep this tab visible.', 'HTML 支持离线播放。无声 WebM 按实时长度录制，请保持此页可见。')}</p><small id="videoHelp"></small>`,
    btn('video', 'film', t('Record WebM', '录制 WebM'), 'outline') +
      btn('html', 'down', t('Save HTML', '保存 HTML'), 'primary'),
  )
  const support = !!videoType()
  const set = () => {
    const mode = shareMode()
    $('#confirmWrap').hidden = mode === 'safe'
    const blocked = mode !== 'safe' && !$('#consent').checked
    $('[data-a=html]').disabled = blocked
    $('[data-a=video]').disabled = blocked || !support || seconds > 180
    $('#videoHelp').textContent = support
      ? seconds > 180
        ? t('Trim the reel to 3 minutes for video.', '视频需剪至 3 分钟以内。')
        : ''
      : t('WebM recording is unavailable in this browser.', '当前浏览器不支持 WebM 录制。')
    if ($('#payload').open) $('#raw').textContent = JSON.stringify(exportRows(), null, 2)
    else $('#raw').textContent = ''
  }
  $('#payload').ontoggle = set
  $('#consent').onchange = set
  for (const radio of modal.querySelectorAll('input[name=mode]'))
    radio.onchange = () => {
      $('#consent').checked = false
      reviewed = null
      const box = $('#review')
      box.replaceChildren()
      if (['text', 'notes'].includes(shareMode())) {
        const { hits, masked } = Splice.audit(exportRows())
        const types = {
          key: t('possible key', '疑似密钥'),
          email: t('email', '邮箱'),
          home: t('home folder', '用户目录'),
        }
        const message = hits
          .slice(0, 10)
          .map((h) => '#' + h.clip + ' ' + h.field + ' · ' + types[h.type] + ' × ' + h.count)
          .join(' / ')
        box.innerHTML = hits.length
          ? `<p class="danger">${t('Potential sensitive matches', '疑似隐私内容')} · ${hits.reduce((n, h) => n + h.count, 0)}</p><small>${esc(message)} ${t('Detection may miss private text. Review the payload.', '检测可能漏报，请核对实际导出数据。')}</small>`
          : `<p class="danger">${t('No known patterns matched. Check the text yourself.', '没有匹配到已知格式，仍需自己检查。')}</p>`
        if (hits.length) {
          const maskButton = document.createElement('button')
          maskButton.textContent = t('Mask matches', '遮盖匹配项')
          maskButton.className = 'outline'
          maskButton.id = 'redact'
          maskButton.onclick = () => {
            reviewed = masked
            $('#consent').checked = false
            $('#payload').open = true
            box.textContent = t(
              'Matches masked in this export. Review before sharing.',
              '本次导出已遮盖匹配项，请复核。',
            )
            set()
          }
          box.append(maskButton)
        }
      }
      if (shareMode() === 'summary') $('#payload').open = true
      set()
    }
  set()
}
function shareMode() {
  return modal.querySelector('[name=mode]:checked')?.value || 'safe'
}
function exportRows() {
  if (reviewed) return reviewed
  if (shareMode() === 'summary') return Splice.summary(session.clips, selected, zh)
  return shareMode() === 'notes' ? noteRows() : Splice.cut(session.clips, selected, shareMode() === 'text')
}
function videoType() {
  if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) return ''
  return ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find((m) =>
    MediaRecorder.isTypeSupported(m),
  )
}
async function record(rows) {
  const mimeType = videoType(),
    total = step * rows.length * 1000
  if (!mimeType || total > 180000) return
  let stream, recorder, frame
  stopVideo = false
  exporting = true
  popup(
    t('Recording WebM', '正在录制 WebM'),
    `<canvas id="record" width="1280" height="720"></canvas><progress max="1" value="0"></progress><p>${t('Keep this tab visible to finish the recording.', '请保持本页可见直至录制完成。')}</p>`,
    btn('stop', 'close', t('Cancel', '取消'), 'outline'),
  )
  try {
    const canvas = $('#record')
    drawFrame(canvas, rows, 0, 0, zh)
    stream = canvas.captureStream(24)
    recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 3500000 })
    const chunks = []
    await new Promise((resolve, reject) => {
      recorder.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data)
      }
      recorder.onerror = () => reject(Error('recorder'))
      recorder.onstop = resolve
      recorder.start(500)
      const start = performance.now()
      function tick(now) {
        try {
          if (stopVideo) {
            recorder.stop()
            return
          }
          const progress = Math.max(0, Math.min(1, (now - start) / total)),
            pos = progress * rows.length,
            i = Math.min(rows.length - 1, Math.floor(pos))
          drawFrame(canvas, rows, i, pos - i, zh)
          $('progress').value = progress
          if (progress >= 1) recorder.stop()
          else frame = requestAnimationFrame(tick)
        } catch (e) {
          reject(e)
        }
      }
      frame = requestAnimationFrame(tick)
    })
    if (!stopVideo) {
      if (!chunks.length) throw Error('empty')
      download(new Blob(chunks, { type: 'video/webm' }), 'AgentSplice-reel.webm')
    }
    modal.close()
    notify(stopVideo ? t('Recording canceled', '录制已取消') : t('WebM exported', '已导出 WebM'))
  } catch {
    modal.close()
    notify(t('Recording failed. Try exporting HTML.', '录制失败，可导出 HTML。'))
  } finally {
    exporting = false
    cancelAnimationFrame(frame)
    if (recorder?.state === 'recording') recorder.stop()
    stream?.getTracks().forEach((track) => track.stop())
  }
}
let generation = 0
async function load(file) {
  if (!file || exporting) return
  const token = ++generation
  pause()
  try {
    if (file.size > Splice.maxBytes) throw Error('size')
    const raw = await file.text()
    if (token !== generation) return
    const next = Splice.decode(raw)
    modal.close()
    session = next
    selected = session.clips.map(() => true)
    demo = false
    phase = active = 0
    mask = true
    search = filter = ''
    render()
    notify(t('Session loaded locally', '已在本机载入会话'))
  } catch (e) {
    if (token !== generation) return
    notify(
      e.message === 'size' || e.message === 'count'
        ? t('Limit: 32 MiB or 50,000 records.', '上限 32 MiB 或 5 万条记录。')
        : t(
            'No supported events found. Try JSONL or a JSON array.',
            '没有找到可识别的事件，请尝试 JSONL 或 JSON 数组。',
          ),
    )
  }
}
function action(a) {
  if (exporting) {
    if (a === 'stop') stopVideo = true
    return
  }
  switch (a) {
    case 'help':
      help()
      break
    case 'open':
      modal.close()
      $('#file').click()
      break
    case 'sample':
      generation++
      modal.close()
      sample()
      render()
      break
    case 'language':
      zh = !zh
      if (demo) {
        const next = Splice.decode(JSON.stringify(sampleData(zh)))
        next.clips.forEach((x, i) => (x.caption = session.clips[i]?.caption))
        session = next
      }
      render()
      break
    case 'play':
      toggle()
      break
    case 'next':
    case 'prev':
      pause()
      jump(Math.max(0, Math.min(indices.length - 1, indices.indexOf(active) + (a === 'prev' ? -1 : 1))))
      break
    case 'focus':
      focusClip()
      break
    case 'saveCaption':
      current().caption = $('#caption').value.trim()
      modal.close()
      notify(t('Caption saved in this tab', '已在本页保存字幕'))
      break
    case 'reveal':
    case 'mask': {
      const caption = $('#caption')?.value
      mask = !mask
      search = ''
      render()
      if (a === 'reveal') {
        focusClip()
        $('#caption').value = caption || ''
      }
      break
    }
    case 'auto':
      selected = Splice.highlights(session.clips)
      active = 0
      filter = search = ''
      render()
      notify(t('Highlights selected. Select all to reset.', '已自动精选。可按全选恢复。'))
      break
    case 'reset':
      selected.fill(true)
      filter = search = ''
      render()
      break
    case 'failure': {
      const failed = session.clips.map((r, i) => (r.kind === 'fail' ? i : -1)).filter((i) => i >= 0)
      if (failed.length) {
        search = filter = ''
        $('#q').value = $('#filter').value = ''
        go(failed.find((i) => i > active) ?? failed[0])
      }
      break
    }
    case 'pr':
      prTimeline()
      break
    case 'export':
      share()
      break
    case 'html':
    case 'video':
      if (shareMode() !== 'safe' && !$('#consent').checked) return
      if (a === 'video') {
        record(exportRows())
        break
      }
      download(
        new Blob([replayHTML(exportRows(), zh, step)], { type: 'text/html;charset=utf-8' }),
        'AgentSplice-replay.html',
      )
      modal.close()
      notify(t('Offline replay exported', '已导出离线回放'))
      break
    case 'close':
      modal.close()
      break
  }
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('button')
  if (!b || b.disabled) return
  if (b.dataset.a) return action(b.dataset.a)
  if ('goto' in b.dataset) return go(Number(b.dataset.goto))
  if ('select' in b.dataset) {
    const i = Number(b.dataset.select)
    if (selected[i] && indices.length === 1) return notify(t('Keep at least one clip', '请保留至少一个片段'))
    selected[i] = !selected[i]
    update(false)
  }
})
modal.oncancel = (e) => {
  if (exporting) {
    e.preventDefault()
    stopVideo = true
  }
}
document.addEventListener('keydown', (e) => {
  if (modal.open || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || e.ctrlKey || e.metaKey || e.altKey)
    return
  if (e.code === 'Space' && e.target.tagName === 'BUTTON') return
  const a = { Space: 'play', ArrowLeft: 'prev', ArrowRight: 'next' }[e.code]
  if (a) {
    e.preventDefault()
    action(a)
  }
})
$('#file').onchange = (e) => {
  load(e.target.files[0])
  e.target.value = ''
}
let dragTimer
document.addEventListener('dragover', (e) => {
  e.preventDefault()
  if (modal.open || !e.dataTransfer.types.includes('Files')) return
  const drop = $('#drop')
  drop.hidden = false
  drop.textContent = t('Drop a JSONL or JSON file', '松开以导入 JSONL 或 JSON')
  clearTimeout(dragTimer)
  dragTimer = setTimeout(() => (drop.hidden = true), 240)
})
document.addEventListener('drop', (e) => {
  e.preventDefault()
  $('#drop').hidden = true
  if (!modal.open) load(e.dataTransfer.files[0])
})
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    pause()
    if (exporting) stopVideo = true
  }
})
window.addEventListener('resize', resize)
sample()
render()
