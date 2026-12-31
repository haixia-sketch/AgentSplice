'use strict'
// Normalization is intentionally lossy. Only visible messages and tool activity
// are candidates for a clip. No tool call is ever executed.
const Splice = (() => {
  const kinds = ['ask', 'say', 'read', 'edit', 'run', 'tool', 'pass', 'fail', 'unknown']
  const maxRecords = 50000,
    maxClips = 5000,
    maxChars = 2400,
    maxBytes = 32 * 1024 * 1024
  function clean(v) {
    if (typeof v !== 'string') return ''
    return v
      .replace(/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\|$)/g, '')
      .replace(/(?:\x1b\[|\x9b)[0-?]*[ -/]*[@-~]/g, '')
      .replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, '')
      .trim()
  }
  const short = (v, n = maxChars) => {
    const s = clean(v)
    if (s.length <= n) return s
    if (n < 500) return s.slice(0, n - 1) + '…'
    const start = Math.floor(n * 0.36)
    const middle = s.slice(start, s.length - Math.floor(n * 0.45))
    const error = middle.match(
      /^.{0,140}\b(?:FAIL(?:ED)?|ERROR|Exception|AssertionError)\b[^\n]{0,140}/im,
    )?.[0]
    const gap = error ? '\n…\n' + error + '\n…\n' : '\n…\n'
    return s.slice(0, start) + gap + s.slice(-(n - start - gap.length))
  }
  const first = (v) => short(v, 160).split('\n')[0]
  // Only fixed, public phrases can enter a summary. Never repeat arbitrary
  // arguments, script names, paths or tokens back into a summary.
  function commandInfo(raw) {
    const cmd = clean(raw)
      .replace(/^\$\s*/, '')
      .trim()
    let body = cmd.slice(0, 4096)
    for (let depth = 0; depth < 4; depth++) {
      const wrapper = body.match(
        /^(?:(?:\S*[/\\])?(?:bash|zsh|sh|fish|ksh|dash)(?:\.exe)?\s+-[a-z]*c|(?:\S*[/\\])?(?:pwsh|powershell)(?:\.exe)?(?:\s+-(?:noprofile|noninteractive|nologo))*\s+-(?:c|command)|cmd(?:\.exe)?\s+\/c)\s+([\s\S]+)$/i,
      )
      if (!wrapper) break
      body = wrapper[1].trim()
      if (/^['"]/.test(body) && body[0] === body.at(-1)) body = body.slice(1, -1)
    }
    // Split outside quotes. These are labels only. Never run or expand the shell.
    const segments = []
    let part = '',
      quote = ''
    for (let i = 0; i < body.length; i++) {
      const c = body[i]
      if (c === '\\' && i + 1 < body.length) {
        part += c + body[++i]
        continue
      }
      if (quote) {
        if (c === quote) quote = ''
        part += c
        continue
      }
      if (c === "'" || c === '"') {
        quote = c
        part += c
        continue
      }
      if (c === '|' || c === ';' || c === '\n' || (c === '&' && body[i + 1] === '&')) {
        const op = (c === '|' || c === '&') && body[i + 1] === c ? c + body[++i] : c
        segments.push({ part, op })
        part = ''
        continue
      }
      part += c
    }
    segments.push({ part, op: '' })
    let best = null
    for (const [i, s] of segments.entries()) {
      let part = s.part.trim().replace(/\s+/g, ' ').toLowerCase()
      for (let n = 0; n < 10; n++) {
        const trimmed = part.replace(
          /^(?:env|sudo(?: -[a-z]+)*|timeout \d+(?:\.\d+)?[smhd]?|[a-z_]\w*=(?:"[^"]*"|'[^']*'|\S+)|uv run|poetry run|npx (?:--yes|-y))\s+/i,
          '',
        )
        if (trimmed === part) break
        part = trimmed
      }
      part = part
        .replace(/^(?:\.\/)?node_modules\/\.bin\//, '')
        .replace(
          /^(npm|pnpm|yarn|bun) (?:(?:--prefix|--filter|--cwd|--workspace|-c|-w|-f)(?:=| )(?:"[^"]*"|'[^']*'|\S+) )+/,
          '$1 ',
        )
      const match = identify(part)
      if (!match.group) continue
      const uncertain = segments
        .slice(i)
        .some(
          (v, j) =>
            v.op === '|' ||
            v.op === '||' ||
            ((v.op === ';' || v.op === '\n') && segments[i + j + 1]?.part.trim()),
        )
      if (!best || match.group === 'test')
        best = { ...match, cmd, uncertain: uncertain || cmd.length > 4096 || !!quote }
    }
    return best || { group: '', cmd, label: '', uncertain: false }
  }
  function identify(cmd) {
    const tests = [
      [
        /^(?:deno test|php artisan test|swift test|ctest|make check|node (?:\.\/)?(?:tests?|spec)\/[^\s]+\.[mc]?js)\b/,
        'test',
        'Tests',
      ],
      [/^(npm|pnpm|yarn|bun) (?:run )?(?:test|t)(?:\b|:)/, 'test', 'JS tests'],
      [/^(?:npx |pnpm exec |bunx )?(?:jest|vitest|mocha|playwright test|cypress run)\b/, 'test', 'JS tests'],
      [/^node (?:[^ ]+ )*--test\b/, 'test', 'node --test'],
      [
        /^(?:python(?:3(?:\.\d+)?)? -m |uv run |poetry run )?(?:py\.test|pytest|unittest)\b/,
        'test',
        'Python tests',
      ],
      [/^go test\b/, 'test', 'go test'],
      [/^(?:php )?(?:(?:\.\/)?vendor\/bin\/)?phpunit\b/, 'test', 'PHPUnit'],
      [/^cargo test\b/, 'test', 'cargo test'],
      [/^dotnet test\b/, 'test', 'dotnet test'],
      [/^(?:make test|mvn test|gradle test|\.\/gradlew test|bundle exec rspec)\b/, 'test', 'Tests'],
      [
        /^(?:(?:npm|yarn|pnpm|bun) (?:run )?(?:check|typecheck|lint)|(?:npx )?(?:eslint|tsc|ruff)|go vet|cargo (?:check|clippy))\b/,
        'check',
        'Static checks',
      ],
      [
        /^(?:(?:npm|yarn|pnpm|bun) (?:run )?build|go build|cargo build|dotnet build|cmake --build)\b/,
        'build',
        'Build',
      ],
    ]
    for (const [pattern, group, label] of tests)
      if (pattern.test(cmd)) {
        const js = cmd.match(/^(npm|yarn|pnpm|bun) (?:run )?test(?:\s|$)/)
        return { group, cmd, label: js ? js[1] + ' test' : label }
      }
    return { group: '', cmd, label: '' }
  }
  // Match complete reporter lines. A case called "shows 2 errors" or an
  // error message printed during a passing test is not a failure count.
  function reportLine(line) {
    if (/^(?:#|ℹ️?)\s+(pass|fail)\s+\d+$/.test(line)) {
      const [, state, count] = line.split(/\s+/)
      return Number(count) ? state : 'empty'
    }
    if (/^ok\s+\S+\s+(?:\d+(?:\.\d+)?s|\(cached\))$/.test(line)) return 'pass'
    if (/^fail\s+\S+\s+(?:\d+(?:\.\d+)?s|\[build failed\])$/.test(line)) return 'fail'
    if (/^ok \(\d+ tests?, \d+ assertions?\)$/.test(line)) return 'pass'
    if (/^failed \((?:errors|failures)=\d+(?:, (?:errors|failures|skipped)=\d+)*\)$/.test(line)) return 'fail'
    if (/^test result: (?:ok|failed)\. \d+ passed; \d+ failed(?:;|$)/.test(line))
      return line.startsWith('test result: failed.') || /; [1-9]\d* failed\b/.test(line) ? 'fail' : 'pass'
    // Strip known reporter decorations, never arbitrary text after a count.
    let body = line.replace(/^\[(?:info|error)\]\s*/, '').replace(/^=+\s*/, '')
    const banner = body.match(/^(passed|failed)!\s*-\s*/)
    if (banner) body = body.slice(banner[0].length).split(/,\s*duration:/, 1)[0]
    body = body
      .replace(
        /^(?:test files|test suites|tests)(?:\s*:)?\s+(?=\d+ (?:passed|failed|skipped|total|pending|errors?))/,
        '',
      )
      .replace(/=+$/, '')
      .trimEnd()
      .replace(/\s+in \d+(?:\.\d+)?s$/, '')
      .replace(/\s+\(\d+(?:\.\d+)?(?:ms|s|m)?\)$/, '')
      .replace(/\.$/, '')
    const fields = body.split(/[,|]/)
    let failed = banner?.[1] === 'failed',
      passed = false,
      run = 0,
      ignored = 0
    for (const field of fields) {
      const token = field.trim()
      const direct = token.match(
        /^(\d+)\s+(?:tests?\s+)?(passed|passing|failed|failing|failures?|errors?|examples?|skipped|ignored|pending|todo|total|xfailed|xpassed|deselected|warnings?)$/,
      )
      const pair =
        !direct &&
        token.match(
          /^(tests run|tests|assertions|passed|failed|failures?|errors?|skipped|total)\s*[:=]\s*(\d+)$/,
        )
      if (!direct && !pair) return ''
      const key = direct ? direct[2] : pair[1]
      const value = Number(direct ? direct[1] : pair[2])
      if (!value) continue
      if (/^(?:fail|error)/.test(key)) failed = true
      if (key.startsWith('pass')) passed = true
      if (key === 'tests run' || key.startsWith('example')) run = value
      if (key === 'skipped' || key === 'pending' || key === 'ignored') ignored += value
    }
    return failed ? 'fail' : passed || run > ignored ? 'pass' : 'empty'
  }
  function testEvidence(raw) {
    const text = clean(raw.replace(/\r/g, '\n'))
    let summary = false,
      passed = false,
      failMarker = false,
      passMarker = false
    // Walk lines once without a multiline whitespace search or an array
    // containing every blank line. Skip oversized, non-summary content.
    for (let start = 0; start < text.length;) {
      const nl = text.indexOf('\n', start)
      const end = nl < 0 ? text.length : nl
      const line = end - start <= 2048 ? text.slice(start, end).trim().toLowerCase() : ''
      start = end + 1
      if (!line || /^[✓✔√]/.test(line)) continue
      const report = reportLine(line)
      if (report === 'fail') return { failed: true, passed: false }
      if (report) summary = true
      if (report === 'pass') passed = true
      if (/^(?:--- fail:|fail(?:ed)?(?:\s|$)|not ok \d+\b|failures!$)/.test(line)) failMarker = true
      if (/^(?:pass(?:\s|$)|ok$)/.test(line)) passMarker = true
    }
    return summary ? { failed: false, passed } : { failed: failMarker, passed: !failMarker && passMarker }
  }
  function info(row) {
    if (row.command) return commandInfo(row.command)
    const firstLine = first(row.detail)
    const meta = commandInfo(firstLine)
    return meta.group ? meta : commandInfo(row.title)
  }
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
        /^(?:#\s*AGENTS\.md instructions for\b|<(?:environment_context|permissions instructions|system-reminder|developer_instructions|user_instructions|turn_aborted|local-command-|command-name|command-message|command-args|task-notification|subagent_notification|teammate-message|context_summary|system_instruction|user_action|functions\.)\b)/i.test(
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
      if (c && kind === 'run') c.command = clean(cmd).slice(0, 4097)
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
      const meta = info(c)
      const rawOutput =
        typeof obj?.output === 'string'
          ? obj.output
          : typeof value === 'string'
            ? value
            : Array.isArray(value)
              ? value
                  .filter((v) => v?.type === 'text')
                  .map((v) => v.text)
                  .join('\n')
              : [value?.stdout, value?.stderr, text].filter((v) => typeof v === 'string').join('\n')
      const evidence = c.kind === 'run' && meta.group === 'test' ? testEvidence(rawOutput) : {}
      const fail = isError === true || (hasExit && Number(exit) !== 0) || evidence.failed
      if (fail) c.kind = 'fail'
      else if (c.kind === 'run' && meta.group && meta.uncertain && !evidence.passed) c.kind = 'unknown'
      else if (c.kind === 'run' && (hasExit || isError === false || evidence.passed)) {
        c.succeeded = true
        if (meta.group) c.kind = 'pass'
      }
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
      if (
        row.isSidechain ||
        row.isCompactSummary ||
        row.isMeta ||
        row.isApiErrorMessage ||
        row.message?.model === '<synthetic>'
      ) {
        ignored++
        return
      }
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
    // Reserve the last failure, its nearest patch and a matching recovery
    // before spending space on context. Only emit clips in source order.
    const selected = new Set(),
      max = 12
    const keep = (i) => {
      if (i >= 0 && i < rows.length && selected.size < max) selected.add(i)
    }
    const firstAsk = rows.findIndex((x) => x.kind === 'ask')
    const lastSay = rows.findLastIndex((x) => x.kind === 'say')
    const failures = [],
      passes = [],
      edits = []
    const meta = rows.map(info)
    rows.forEach((r, i) => {
      if (r.kind === 'fail') failures.push(i)
      if (r.kind === 'edit') edits.push(i)
      if (
        r.kind === 'pass' &&
        (meta[i].group || !/^(git |mkdir |cd |ls |echo |pwd\b|dir\b)/.test(meta[i].cmd))
      )
        passes.push(i)
    })
    keep(firstAsk)
    keep(lastSay)
    const keepArc = (f) => {
      if (f === undefined) return
      keep(f)
      const matches = (i) => i > f && meta[i].cmd && meta[i].cmd.length <= 4096 && meta[i].cmd === meta[f].cmd
      const same = rows.findIndex((r, i) => (r.succeeded || r.kind === 'pass') && matches(i))
      const retry = rows.findIndex((r, i) => r.kind === 'unknown' && matches(i))
      const related = passes.find((i) => i > f && meta[i].group && meta[i].group === meta[f].group)
      const end =
        (same >= 0 ? same : retry >= 0 ? retry : undefined) ??
        related ??
        (!meta[f].group ? passes.find((i) => i > f && meta[i].group === 'test') : undefined)
      keep(end)
      keep(edits.findLast((i) => i > f && i < (end ?? rows.length)))
      keep(retry)
      keep(edits.findLast((i) => i < f))
    }
    keepArc(failures.at(-1))
    const lastTest = failures.findLast((i) => meta[i].group === 'test')
    if (lastTest !== failures.at(-1)) keepArc(lastTest)
    keep(passes.findLast((i) => meta[i].group === 'test'))
    keep(passes.at(-1))
    keep(edits.at(-1))
    keep(rows.findLastIndex((x) => x.kind === 'ask'))
    for (const f of failures.slice(-4).reverse()) keepArc(f)
    for (const i of edits.slice(-3).reverse()) keep(i)
    if (!selected.size) {
      keep(0)
      keep(rows.length - 1)
    }
    return rows.map((_, i) => selected.has(i))
  }
  const eventNames = (zh) =>
    zh
      ? {
          ask: '提出任务',
          say: '助手回复',
          read: '检查文件',
          edit: '编辑文件',
          tool: '工具调用',
          run: '运行命令',
          unknown: '结果未知',
          pass: '检查通过',
          fail: '操作失败',
        }
      : {
          ask: 'Request',
          say: 'Agent reply',
          read: 'Inspect file',
          edit: 'Edit file',
          tool: 'Tool call',
          run: 'Command',
          unknown: 'Result unknown',
          pass: 'Check passed',
          fail: 'Failure',
        }
  // Only allowlisted labels may reach either technical export.
  function technicalTag(row) {
    if (['read', 'edit'].includes(row.kind))
      return (
        clean(row.path)
          .toLowerCase()
          .match(
            /\.(?:js|ts|jsx|tsx|css|html|json|toml|xml|yaml|yml|py|go|rs|java|cs|cpp|cc|h|rb|sql|md|sh|ps1|vue|svelte|swift|kt|dart)$/,
          )?.[0] || ''
      )
    return ['fail', 'pass', 'run', 'unknown'].includes(row.kind) ? info(row).label : ''
  }
  function summary(rows, selected, zh = false) {
    const chosen = rows.filter((_, i) => selected[i])
    const names = eventNames(zh)
    return chosen.map((row) => {
      const kind = kinds.includes(row.kind) ? row.kind : 'tool'
      const tag = technicalTag(row)
      const file = kind === 'read' || kind === 'edit'
      const title = names[kind] + (file && tag ? ' · ' + tag : '')
      return { kind, title, detail: !file && tag ? title + '\n\n' + tag : title }
    })
  }
  // Best effort only. Report categories and positions, never matched values.
  function audit(rows) {
    const patterns = [
      [
        'key',
        /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----[\s\S]*?(?:-----END (?:[A-Z0-9]+ )*PRIVATE KEY-----|$)/g,
      ],
      [
        'key',
        /\b(?:AIza[A-Za-z0-9_-]{18,}|npm_[\w-]{12,}|eyJ[\w-]{5,}\.[\w-]{5,}\.[\w-]{5,}|(?:Authorization:\s*)?Basic\s+[A-Za-z0-9+/]{8,}={0,2})/gi,
      ],
      [
        'key',
        /(?:\b[a-z]\w{0,50}_|--)(?:password|passwd|secret(?:_access_key)?|token|api[_-]?key|access[_-]?token)["']?(?:\s*[:=]\s*|\s+)(?:"[^"\r\n]*"|'[^'\r\n]*'|[^\s"',;]+)/gi,
      ],
      [
        'key',
        /\b(?:sk-[a-z0-9_-]{8,}|gh[pousr]_[a-z0-9_]{10,}|github_pat_[a-z0-9_]{12,}|AKIA[A-Z0-9]{16}|xox[baprs]-[\w-]{8,}|Bearer\s+[\w.+=/-]{8,})/gi,
      ],
      ['key', /\b(?:api[_-]?key|access[_-]?token|password|secret|token)["']?\s*[:=]\s*["']?[^\s"',;]{4,}/gi],
      ['email', /\b[\w.+-]{1,64}@[\w.-]{1,190}\.[a-z]{2,32}\b/gi],
      ['home', /(?:[a-z]:[\\/]{1,4}Users[\\/]{1,4}|\/(?:Users|home)\/)[^\\/\r\n"']{1,128}/gi],
    ]
    const hits = []
    const masked = rows.map((row, i) => {
      const next = { ...row }
      for (const field of ['title', 'detail', 'path']) {
        if (!next[field]) continue
        for (const [type, pattern] of patterns) {
          let count = 0
          next[field] = next[field].replace(pattern, () => {
            count++
            return '[redacted]'
          })
          if (count) hits.push({ clip: i + 1, field, type, count })
        }
      }
      return next
    })
    return { hits, masked }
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
  // Keep captions inside one GFM table cell. Encode ASCII punctuation so
  // Markdown, raw HTML, @mentions and issue references stay literal.
  const literalCell = (value) =>
    value.replace(/[!-/:-@[-`{-~]/g, (char) => '&#' + char.charCodeAt(0) + ';')

  function timeline(rows, selected, { technical = false, captions = false, zh = false } = {}) {
    const chosen = rows.filter((_, i) => selected[i])
    if (!chosen.length) throw Error('empty')
    const names = eventNames(zh)
    const count = chosen.length
    const heading = zh ? '编程会话 · ' + count + ' 个片段' : 'Coding session · ' + count + (count === 1 ? ' clip' : ' clips')
    const headers = zh ? ['步骤', '事件'] : ['Step', 'Event']
    if (technical) headers.push(zh ? '技术标签' : 'Label')
    if (captions) headers.push(zh ? '字幕' : 'Caption')
    // Captions are written in the editor. Never fall back to a log title.
    const checked = captions
      ? audit(chosen.map((row) => ({ title: short(row.caption, 160).replace(/\s+/g, ' ') })))
      : null
    const matches = checked?.hits.reduce((sum, h) => sum + h.count, 0) || 0
    const lines = []
    let start = 0
    chosen.forEach((row, i) => {
      const kind = kinds.includes(row.kind) ? row.kind : 'tool'
      const tag = technical ? technicalTag(row) : ''
      const caption = checked?.masked[i].title || ''
      const prev = lines.at(-1)
      // Collapse only adjacent, visibly identical rows. The step range is
      // relative to the selected cut, so excluded events leave no gaps.
      if (prev && prev.kind === kind && prev.tag === tag && prev.caption === caption) {
        prev.step = start + '–' + (i + 1)
      } else {
        start = i + 1
        lines.push({ step: String(start), kind, label: names[kind], tag, caption })
      }
    })
    const row = (cells) => '| ' + cells.join(' | ') + ' |'
    const table = [row(headers), row(headers.map(() => '---'))]
    for (const line of lines) {
      const cells = [line.step, line.label]
      if (technical) cells.push(line.tag ? '`' + line.tag + '`' : '')
      if (captions) cells.push(literalCell(line.caption))
      table.push(row(cells))
    }
    const markdown = '### ' + heading + '\n\n' + table.join('\n') + '\n'
    return { heading, headers, lines, matches, markdown }
  }
  function clock(ms) {
    if (ms === null || !Number.isFinite(ms)) return '—'
    const s = Math.max(0, Math.floor(ms / 1000)),
      pad = (v) => String(v).padStart(2, '0')
    return (
      (s >= 3600 ? pad(Math.floor(s / 3600)) + ':' : '') + pad(Math.floor(s / 60) % 60) + ':' + pad(s % 60)
    )
  }
  return { decode, cut, highlights, summary, timeline, audit, clock, kinds, maxClips, maxRecords, maxBytes }
})()
if (typeof module !== 'undefined') module.exports = Splice
