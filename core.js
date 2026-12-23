'use strict'
// Normalization is intentionally lossy. Only visible messages and tool activity
// are candidates for a clip. No tool call is ever executed.
const Splice = (() => {
  const kinds = ['ask', 'say', 'read', 'edit', 'run', 'tool', 'pass', 'fail']
  const maxRecords = 50000,
    maxClips = 5000,
    maxChars = 2400,
    maxBytes = 32 * 1024 * 1024
  const clean = (v) =>
    typeof v === 'string'
      ? v.replace(/[\u0000-\u0008\u000b-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, '').trim()
      : ''
  const short = (v, n = maxChars) => {
    const s = clean(v)
    return s.length > n ? s.slice(0, n - 1) + '…' : s
  }
  const first = (v) => short(v, 160).split('\n')[0]
  function unpack(x) {
    if (typeof x !== 'string') return x || {}
    try {
      return JSON.parse(x) || {}
    } catch {
      return { input: x }
    }
  }
  function message(value) {
    if (typeof value === 'string') return short(value)
    if (!Array.isArray(value)) return ''
    return short(
      value
        .filter((v) => v && ['input_text', 'output_text', 'text'].includes(v.type))
        .map((v) => short(v.text))
        .join('\n'),
    )
  }
  function decode(raw) {
    if (typeof raw !== 'string' || raw.length > maxBytes) throw Error('size')
    let str = raw.replace(/^\uFEFF/, '').trim()
    if (!str) throw Error('empty')
    let malformed = 0,
      ignored = 0,
      trimmed = 0,
      records = 0,
      provider = 'JSON',
      prior = null,
      start = null
    const clips = [],
      calls = new Map(),
      mirrors = [],
      seen = new Map()
    function markProvider(name) {
      provider = provider === 'JSON' || provider === name ? name : 'Mixed'
    }
    function add(kind, title, detail, path, at) {
      if (clips.length >= maxClips) {
        trimmed++
        return null
      }
      const ms = typeof at === 'number' ? at : Date.parse(at)
      const timestamp = Number.isFinite(ms) && Math.abs(ms) < 8.64e15 ? ms : null
      if (timestamp !== null && start === null) start = timestamp
      const row = {
        kind,
        title: first(title),
        detail: short(detail),
        path: short(path, 300),
        at: timestamp,
        order: records,
      }
      clips.push(row)
      return row
    }
    function chat(role, content, at, mirror = false) {
      const text = message(content)
      if (!text || !['user', 'assistant'].includes(role)) return
      if (
        /^<(?:environment_context|permissions instructions|system-reminder|developer_instructions|user_instructions|turn_aborted|local-command-)/i.test(
          text,
        )
      )
        return
      const kind = role === 'user' ? 'ask' : 'say'
      if (mirror) {
        if (mirrors.length < maxClips) mirrors.push({ kind, text, at, order: records })
        else trimmed++
        return
      }
      const key = kind + ':' + text
      if (seen.size < maxClips || seen.has(key)) seen.set(key, (seen.get(key) || 0) + 1)
      add(kind, first(text), text, '', at)
    }
    function tool(name, args, id, at) {
      const input = unpack(args),
        display = clean(name) || 'Tool'
      const cmd =
        typeof input.command === 'string'
          ? input.command
          : Array.isArray(input.command)
            ? input.command.filter((x) => typeof x === 'string').join(' ')
            : clean(input.cmd)
      const patch = clean(input.patch || input.input)
      const file =
        clean(input.file_path || input.path || input.filename) ||
        patch.match(/^\*\*\* (?:Update|Add|Delete) File: (.+)$/m)?.[1] ||
        ''
      let kind = 'tool'
      if (/apply_patch|edit|write_file|^write$|multi_edit|create_file/i.test(display)) kind = 'edit'
      else if (/^(?:read|view|glob|grep|find|list|search)/i.test(display)) kind = 'read'
      else if (/bash|exec|shell|terminal|command|powershell/i.test(display)) {
        kind = /^\s*(?:cat|ls|rg|head|tail|grep|dir|find|sed -n|Get-Content|Get-ChildItem)\b/i.test(cmd || '')
          ? 'read'
          : 'run'
      }
      const delta =
        typeof input.old_string === 'string' || typeof input.new_string === 'string'
          ? [
              ['-', input.old_string],
              ['+', input.new_string],
            ]
              .map(([mark, v]) =>
                typeof v === 'string' && v
                  ? mark +
                    ' ' +
                    short(v)
                      .split('\n')
                      .join('\n' + mark + ' ')
                  : '',
              )
              .filter(Boolean)
              .join('\n')
          : ''
      const detail =
        delta || patch || clean(input.content) || clean(cmd) || clean(input.pattern) || file || display
      const label = first(cmd) || first(file) || first(input.pattern) || display
      const c = add(kind, label, detail, file, at)
      if (c && typeof id === 'string' && id) calls.set(id, c)
    }
    function result(id, value, isError, at, code) {
      const c = calls.get(id)
      if (!c) return
      calls.delete(id)
      let text = message(value)
      if (value && typeof value === 'object' && !Array.isArray(value))
        text = short(value.stdout || value.output || value.stderr || value.text)
      const obj = typeof value === 'string' && value.trim().startsWith('{') ? unpack(value) : value
      if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
        code = code ?? obj.exit_code ?? obj.metadata?.exit_code
        if (typeof obj.output === 'string') text = short(obj.output)
      }
      const exit =
        code ??
        text.match(
          /(?:Process exited with code|Exit code:|exit_code["']?\s*:|exited with status)\s*(-?\d+)/i,
        )?.[1]
      const hasExit = exit != null && /^-?\d+$/.test(String(exit))
      const fail = isError === true || (hasExit && Number(exit) !== 0)
      if (fail) c.kind = 'fail'
      else if (c.kind === 'run' && (hasExit || isError === false)) c.kind = 'pass'
      if (text) c.detail = short(c.detail + '\n\n' + text)
      const end = Date.parse(at)
      if (Number.isFinite(end) && c.at !== null && end > c.at) c.elapsed = end - c.at
    }
    function accept(row) {
      if (++records > maxRecords) throw Error('count')
      if (!row || typeof row !== 'object' || Array.isArray(row)) {
        ignored++
        return
      }
      const rawTime = row.timestamp ?? row.time
      const at = typeof rawTime === 'number' || typeof rawTime === 'string' ? rawTime : null
      if (row.type === 'session_meta' || row.type === 'turn_context') {
        markProvider('Codex')
        ignored++
        return
      }
      if (row.type === 'response_item') {
        markProvider('Codex')
        const p = row.payload || {}
        if (p.type === 'message' && ['user', 'assistant'].includes(p.role) && p.channel !== 'analysis')
          chat(p.role, p.content, at)
        else if (['function_call', 'custom_tool_call', 'local_shell_call'].includes(p.type))
          tool(p.name || 'shell', p.arguments ?? p.input ?? p.action, p.call_id ?? p.id, at)
        else if (['function_call_output', 'custom_tool_call_output'].includes(p.type))
          result(p.call_id, p.output, p.is_error, at, p.exit_code)
        else ignored++
        return
      }
      if (row.type === 'event_msg') {
        const p = row.payload || {}
        if (['user_message', 'agent_message'].includes(p.type)) {
          markProvider('Codex')
          chat(p.type === 'user_message' ? 'user' : 'assistant', p.message, at, true)
        } else ignored++
        return
      }
      if (['user', 'assistant'].includes(row.type) && row.message && !row.isMeta) {
        markProvider('Claude Code')
        const msg = row.message
        if (msg.role && msg.role !== row.type) {
          ignored++
          return
        }
        if (Array.isArray(msg.content)) {
          for (const block of msg.content) {
            if (!block) continue
            if (block.type === 'tool_use') tool(block.name, block.input, block.id, at)
            else if (block.type === 'tool_result')
              result(block.tool_use_id, block.content, block.is_error, at)
            else if (block.type === 'text') chat(row.type, block.text, at)
          }
        } else chat(row.type, msg.content, at)
        return
      }
      if (kinds.includes(row.kind)) {
        add(row.kind, row.title || row.detail, row.detail || row.title, row.path, at)
        return
      }
      ignored++
    }
    if (str[0] === '[') {
      let list
      try {
        list = JSON.parse(str)
      } catch {
        throw Error('invalid')
      }
      if (!Array.isArray(list)) throw Error('invalid')
      list.forEach(accept)
    } else {
      let singleton = null
      if (str.startsWith('{') && str.includes('\n')) {
        try {
          singleton = JSON.parse(str)
        } catch {}
      }
      if (singleton) accept(singleton)
      else {
        let offset = 0
        while (offset < str.length) {
          let end = str.indexOf('\n', offset)
          if (end === -1) end = str.length
          const line = str.slice(offset, end).trim()
          offset = end + 1
          if (!line) continue
          let row
          try {
            row = JSON.parse(line)
          } catch {
            malformed++
            if (malformed > maxRecords) throw Error('count')
            continue
          }
          accept(row)
        }
      }
    }
    for (const m of mirrors) {
      const key = m.kind + ':' + m.text
      if (seen.get(key)) seen.set(key, seen.get(key) - 1)
      else {
        const c = add(m.kind, first(m.text), m.text, '', m.at)
        if (c) c.order = m.order
      }
    }
    if (!clips.length) throw Error('empty')
    clips.sort((a, b) => a.order - b.order)
    start = clips.find((c) => c.at !== null)?.at ?? null
    for (const row of clips) {
      row.offset = row.at === null || start === null ? null : Math.max(0, row.at - start)
      delete row.at
      delete row.order
      const signature = row.title.trim().toLowerCase()
      if (signature && prior === signature) row.repeat = true
      prior = signature
    }
    return { clips, provider, malformed, ignored, trimmed, records }
  }
  function highlights(rows) {
    const selected = new Set([0, rows.length - 1])
    rows.forEach((r, i) => {
      if (['ask', 'fail', 'edit'].includes(r.kind)) selected.add(i)
      if (r.kind === 'fail') {
        const pass = rows.findIndex((v, k) => k > i && v.kind === 'pass')
        if (pass !== -1) selected.add(pass)
      }
    })
    const lastPass = rows.map((v) => v.kind).lastIndexOf('pass')
    if (lastPass >= 0) selected.add(lastPass)
    return rows.map((v, i) => selected.has(i))
  }
  // Share only an enumerated event kind unless the user explicitly opts in.
  // Construct fresh objects to avoid copying paths, dates, ids or future fields.
  function cut(rows, selected, includeText = false) {
    return rows.flatMap((row, i) => {
      if (!selected[i]) return []
      const kind = kinds.includes(row.kind) ? row.kind : 'tool'
      if (!includeText) return [{ kind }]
      return [{ kind, title: short(row.title, 160), detail: short(row.detail), path: short(row.path, 300) }]
    })
  }
  function clock(ms) {
    if (ms === null || !Number.isFinite(ms)) return '—'
    const s = Math.max(0, Math.floor(ms / 1000)),
      pad = (v) => String(v).padStart(2, '0')
    return (s >= 3600 ? pad(Math.floor(s / 3600)) + ':' : '') + pad(Math.floor(s / 60) % 60) + ':' + pad(s % 60)
  }
  return { decode, cut, highlights, clock, kinds, maxClips, maxRecords, maxBytes }
})()
if (typeof module !== 'undefined') module.exports = Splice
