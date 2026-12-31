const test = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
const fs = require('node:fs')
const { decode, cut, highlights, summary, clock, maxRecords, maxClips } = require('../web/core.js')
const { replayHTML } = require('../web/stage.js')
const sample = require('../web/sample.js')
const example = (name) => fs.readFileSync(path.join(__dirname, '../examples', name + '.jsonl'), 'utf8')
const kinds = (data) => decode(data).clips.map((x) => x.kind)
test('Codex pairs tools with results, extracts patches and deduplicates matching events', () => {
  const raw = example('codex'),
    s = decode(raw)
  assert.equal(s.provider, 'Codex')
  assert.deepEqual(kinds(raw), ['ask', 'fail', 'edit', 'pass', 'say'])
  assert.equal(s.clips[2].path, 'src/player.ts')
  assert.equal(s.clips[1].elapsed, 1000)
  assert.equal(s.clips.at(-1).offset, 12000)
  assert.match(s.clips[3].detail, /6 passed/)
})
test('Claude Code records preserve edits, linked reads and status', () => {
  const raw = example('claude'),
    s = decode(raw)
  assert.equal(s.provider, 'Claude Code')
  assert.deepEqual(kinds(raw), ['ask', 'read', 'edit', 'pass', 'say'])
  assert.match(s.clips[1].detail, /return frames/)
  assert.match(s.clips[2].detail, /- return frames\[i\]\n\+ return/)
  assert.match(s.clips[3].detail, /All six passed/)
  assert.equal(decode(raw + '\n' + example('codex')).provider, 'Mixed')
})
test('visible messages survive missing mirrors without exposing excluded channels', () => {
  const messages = [
    { type: 'event_msg', payload: { type: 'user_message', message: 'First' } },
    { type: 'response_item', payload: { type: 'message', role: 'user', content: 'First' } },
    { type: 'event_msg', payload: { type: 'user_message', message: 'Next' } },
    {
      type: 'response_item',
      payload: { type: 'message', role: 'assistant', channel: 'analysis', content: 'hidden' },
    },
    { type: 'response_item', payload: { type: 'reasoning', content: 'hidden' } },
    { type: 'response_item', payload: { type: 'message', role: 'system', content: 'hidden' } },
    {
      type: 'assistant',
      message: {
        content: [
          { type: 'thinking', thinking: 'hidden' },
          { type: 'text', text: 'Done' },
        ],
      },
    },
    { type: 'user', message: { content: '<system-reminder>hidden' } },
    { type: 'user', isMeta: true, message: { content: 'hidden' } },
  ]
  const s = decode(JSON.stringify(messages))
  assert.deepEqual(
    s.clips.map((x) => x.detail),
    ['First', 'Next', 'Done'],
  )
  assert(!JSON.stringify(s).includes('hidden'))
})
test('interleaved results and unmatched ids cannot create extra clips', () => {
  const row = (p) => ({ type: 'response_item', payload: p })
  const call = (id) =>
    row({ type: 'function_call', name: 'exec_command', arguments: '{"cmd":"npm test"}', call_id: id })
  const result = (id, n) => row({ type: 'function_call_output', call_id: id, output: 'Exit code: ' + n })
  assert.deepEqual(
    kinds(
      JSON.stringify([
        call('one'),
        call('two'),
        result('two', 1),
        result('missing', 1),
        result('one', 0),
        result('one', 1),
      ]),
    ),
    ['pass', 'fail'],
  )
})
test('auto highlights select a matching recovery instead of unrelated successful shell commands', () => {
  const raw = []
  function run(cmd, code) {
    const id = String(raw.length)
    raw.push(
      {
        type: 'response_item',
        payload: {
          type: 'function_call',
          name: 'exec_command',
          arguments: JSON.stringify({ cmd }),
          call_id: id,
        },
      },
      {
        type: 'response_item',
        payload: { type: 'function_call_output', call_id: id, output: 'Exit code: ' + code },
      },
    )
  }
  run('npm test', 1)
  run('git status', 0)
  raw.push({ kind: 'edit', title: 'Update types' })
  run('npm test', 0)
  run('mkdir out', 0)
  raw.push({ kind: 'say', title: 'Done' })
  const { clips } = decode(JSON.stringify(raw))
  assert.deepEqual(
    clips.map((c) => c.kind),
    ['fail', 'run', 'edit', 'pass', 'run', 'say'],
  )
  assert.deepEqual(
    cut(clips, highlights(clips), true).map((c) => c.title),
    ['npm test', 'Update types', 'npm test', 'Done'],
  )
  assert(clips[1].succeeded && clips[4].succeeded)
})
test('a 901-event log keeps a complete final repair within twelve clips', () => {
  const rows = Array.from({ length: 901 }, (_, i) => ({
    kind: ['ask', 'fail', 'edit', 'pass', 'read', 'run'][i % 6],
    title: i % 6 === 1 || i % 6 === 3 ? 'npm test' : '',
  }))
  const result = highlights(rows)
  assert(result.filter(Boolean).length <= 12)
  for (const i of [895, 896, 897]) assert(result[i])
})
test('terminal colors, first error and the final test summary survive long output clipping', () => {
  const output =
    'Exit code: 1\n' +
    'ok\n'.repeat(500) +
    '\x1b[31mFAIL\x1b[0m focus.test.js\n' +
    'more output\n'.repeat(180) +
    '\n1 failed'
  const row = (p) => ({ type: 'response_item', payload: p })
  const s = decode(
    JSON.stringify([
      row({ type: 'function_call', name: 'exec_command', arguments: '{"cmd":"npm test"}', call_id: '1' }),
      row({ type: 'function_call_output', call_id: '1', output }),
    ]),
  )
  const detail = s.clips[0].detail
  assert.equal(s.clips[0].kind, 'fail')
  assert(detail.startsWith('npm test'))
  assert(!detail.includes('[31m'))
  assert(detail.length <= 2400 && detail.includes('FAIL focus.test.js') && detail.endsWith('1 failed'))
})
test('system wrappers, compact summaries and sidechains stay out of user text', () => {
  const hidden = [
    '# AGENTS.md instructions for /sample',
    '<command-name>/x',
    '<task-notification>',
    '<local-command-stdout>',
    '<subagent_notification>',
  ].map((content) => ({ type: 'user', message: { content } }))
  for (const key of ['isMeta', 'isSidechain', 'isCompactSummary', 'isApiErrorMessage'])
    hidden.push({ type: 'user', [key]: true, message: { content: 'skip' } })
  hidden.push({
    type: 'response_item',
    payload: { type: 'message', role: 'user', content: '# AGENTS.md instructions for /sample' },
  })
  hidden.push({ type: 'user', message: { content: 'Keep my question' } })
  assert.deepEqual(
    decode(JSON.stringify(hidden)).clips.map((x) => x.detail),
    ['Keep my question'],
  )
})
test('technical summary and optional masking omit sample private markers', () => {
  const rows = [
    {
      kind: 'fail',
      title: 'npm test -- private-name',
      detail: 'sk-' + 'x'.repeat(18) + ' name@example.org',
      path: 'C:\\Users\\private-name\\src\\index.ts',
    },
    { kind: 'edit', path: '/home/private-name/sample.ts', detail: 'token=private-name' },
    { kind: 'run', title: 'private-name --secret' },
  ]
  const chosen = [true, true, true]
  const result = JSON.stringify(summary(rows, chosen))
  assert(result.includes('npm test') && result.includes('.ts') && result.includes('Failure'))
  assert(!/private-name|example.org|sk-|sample\.ts/.test(result))
  const { masked, hits } = require('../web/core.js').audit(cut(rows, chosen, true))
  assert.deepEqual(new Set(hits.map((x) => x.type)), new Set(['key', 'email', 'home']))
  assert(!/sk-|example.org|Users|\/home\/|token=/.test(JSON.stringify(masked)))
  assert(rows[0].detail.includes('sk-'))
  assert(!JSON.stringify(hits).includes('private-name'))
})

test('technical summary describes each clip independently of other passes and failures', () => {
  for (const zh of [false, true]) {
    const { clips } = decode(JSON.stringify(sample(zh)))
    const reel = summary(clips, highlights(clips), zh)
    const success = zh ? '检查通过' : 'Check passed'
    const failure = zh ? '操作失败' : 'Failure'
    assert.deepEqual(
      reel.map((row) => row.detail),
      [
        zh ? '提出任务' : 'Request',
        zh ? '编辑文件 · .ts' : 'Edit file · .ts',
        failure + '\n\nnpm test',
        zh ? '编辑文件 · .ts' : 'Edit file · .ts',
        success + '\n\nnpm test',
        success + '\n\nBuild',
        zh ? '助手回复' : 'Agent reply',
      ],
    )
    const rows = [
      sessionForCommand('npm test', 'Tests 120 passed (120)')[2],
      sessionForCommand('pytest', '3 failed, 40 passed', 1)[2],
      sessionForCommand('pytest', '43 passed')[2],
      { kind: 'read', path: 'private/file.py' },
    ]
    const mixed = summary(
      rows,
      rows.map(() => true),
      zh,
    )
    assert.deepEqual(
      mixed.map((row) => row.detail),
      [
        success + '\n\nnpm test',
        failure + '\n\nPython tests',
        success + '\n\nPython tests',
        zh ? '检查文件 · .py' : 'Inspect file · .py',
      ],
    )
    for (const [i, row] of rows.entries()) {
      assert.deepEqual(summary([row], [true], zh), [mixed[i]])
    }
  }
})

test('default export is an allowlist, including after a reveal or future field additions', () => {
  const rows = [
    {
      kind: 'edit',
      detail: 'hidden42',
      title: 'hidden42',
      path: 'hidden42',
      caption: 'hidden42',
      future: 'hidden42',
    },
    { kind: 'hidden42', detail: 'hidden42' },
  ]
  const clean = cut(rows, [true, true])
  assert.deepEqual(clean, [{ kind: 'edit' }, { kind: 'tool' }])
  assert(!replayHTML(clean).includes('hidden42'))
  assert.deepEqual(cut(rows, [false, true], true), [
    { kind: 'tool', detail: 'hidden42', title: '', path: '' },
  ])
})
test('rich replay escapes script boundaries and strips raw markup from serialized data', () => {
  const rows = cut([{ kind: 'say', title: '</script><img src=x>', detail: 'A & B < C' }], [true], true)
  const html = replayHTML(rows, true, 1)
  assert.equal((html.match(/<\/script>/gi) || []).length, 1)
  assert(!html.includes('<img src=x>'))
  assert(html.includes('\\u003c/script\\u003e'))
  assert(html.includes('zh-CN'))
})
test('limits, invalid lines, timestamp order and event clipping', () => {
  assert.throws(() => decode(''), /empty/)
  assert.throws(() => decode('['), /invalid/)
  assert.throws(() => decode('null\n'.repeat(maxRecords + 1)), /count/)
  const s = decode('\ufeff{\r\n{"kind":"ask","time":2000}\n{"kind":"pass","time":1000}')
  assert.equal(s.malformed, 1)
  assert.equal(s.clips[1].offset, 0)
  const long = decode('{"kind":"tool"}\n'.repeat(maxClips + 8))
  assert.equal(long.clips.length, maxClips)
  assert.equal(long.trimmed, 8)
  assert.equal(
    decode(JSON.stringify([{ kind: 'edit', detail: 'x'.repeat(4000) }])).clips[0].detail.length,
    2400,
  )
  assert.equal(clock(3602000), '01:00:02')
  assert.equal(clock(null), '—')
})
function sessionForCommand(cmd, stdout = '', code = 0) {
  const row = (payload) => ({ type: 'response_item', payload })
  const pair = (id, exit, output) => [
    row({
      type: 'function_call',
      name: 'exec_command',
      arguments: JSON.stringify({ command: cmd }),
      call_id: id,
    }),
    row({ type: 'function_call_output', call_id: id, output: JSON.stringify({ output, exit_code: exit }) }),
  ]
  return decode(
    JSON.stringify([
      ...pair('f', 1, 'error'),
      { kind: 'edit', title: 'fix' },
      ...pair('p', code, stdout),
      { kind: 'say', detail: 'done' },
    ]),
  ).clips
}
test('explicit failures override a successful shell status, ambiguous pipelines stay unknown', () => {
  for (const cmd of [
    'npm test 2>&1 | tail -20',
    'npm test || true',
    'npm test; echo done',
    'bash -lc "npm test | tee results"',
  ]) {
    for (const output of [
      'FAIL a.test.ts\nTests: 1 failed, 5 passed',
      'FAILED (failures=1)',
      '1 failed',
      'Tests: 12 failed',
      '# fail 1',
      '3 tests failed',
      '0 passed\n1 error',
    ]) {
      const clips = sessionForCommand(cmd, output)
      assert.equal(clips[2].kind, 'fail', cmd + ' ' + output)
      assert(!JSON.stringify(summary(clips, [false, false, true, false])).includes('Check passed'))
    }
    assert.equal(sessionForCommand(cmd, 'finished')[2].kind, 'unknown', cmd)
    assert.equal(sessionForCommand(cmd, 'Tests: 0 failed, 5 passed')[2].kind, 'pass')
    assert.equal(sessionForCommand(cmd, 'Tests: 0 failed')[2].kind, 'unknown')
    assert.equal(sessionForCommand(cmd, '5 passed', 1)[2].kind, 'fail')
  }
  assert.equal(sessionForCommand('npm test', '0 failed')[2].kind, 'pass')
  assert.equal(sessionForCommand('npm test --pattern "a|b"', '')[2].kind, 'pass')
  assert.equal(
    sessionForCommand('npm test', 'x'.repeat(3000) + '\nTests: 1 failed\n' + 'x'.repeat(3000))[2].kind,
    'fail',
  )
})
test('reports complete runner summaries, ignoring test names and incidental log prose', () => {
  const success = [
    ['npm test', '✓ retries after 3 failures\nTests: 6 passed, 6 total'],
    ['npm test', '✓ shows 2 errors in the form\n6 passed'],
    ['npm test', 'console.error Error: 404 not found (expected)\n6 passed, 0 failed'],
    ['npm test 2>&1 | tail -20', '✓ reports 1 failed upload\nTests: 6 passed, 6 total'],
    ['pytest -q', 'test_a.py::test_1_failed_login PASSED\n5 passed in 0.1s'],
    ['pytest -q', '5 passed, 1 xfailed in 0.1s'],
    ['cargo test', 'test result: ok. 5 passed; 0 failed; 0 ignored'],
    ['mvn test', 'Tests run: 5, Failures: 0, Errors: 0, Skipped: 0'],
    ['dotnet test', 'Passed!  - Failed:     0, Passed:     5'],
    ['npx mocha | tail', '6 passing (10ms)'],
    ['node --test | tail', 'ℹ pass 6\nℹ fail 0'],
    ['go test ./... 2>&1 | tail -20', 'ok  \texample/pkg\t0.012s'],
    ['bundle exec rspec | tail', '6 examples, 0 failures'],
    ['npm test 2>&1 | tail -20', 'Tests: 6 passed, 6 total'],
  ]
  const failure = [
    ['npx mocha | tail', '5 passing (10ms)\n1 failing'],
    ['node --test | tail', 'ℹ pass 5\nℹ fail 1'],
    ['npm test 2>&1 | tail -20', 'Tests: 1 failed, 5 passed, 6 total'],
    ['go test ./... 2>&1 | tail -20', '--- FAIL: TestA (0.00s)\nFAIL'],
    ['pytest | tail -5', '1 failed, 5 passed in 0.1s'],
    ['cargo test | tail', 'test result: FAILED. 5 passed; 1 failed;'],
    ['bundle exec rspec | tail', '6 examples, 1 failure'],
    ['python -m unittest 2>&1 | tail', 'FAILED (failures=1)'],
  ]
  assert.equal(success.length + failure.length, 22)
  for (const [expected, samples] of [
    ['pass', success],
    ['fail', failure],
  ]) {
    for (const [cmd, output] of samples) {
      const rows = sessionForCommand(cmd, output)
      assert.equal(rows[2].kind, expected, cmd + ' ' + output)
      if (expected === 'pass') assert(highlights(rows)[2], cmd)
    }
  }
})
test('uncertain retries stay in the cut without implying success', () => {
  const cmd = 'npm test | tail'
  for (const text of ['✓ 1 failed', '✔ shows 2 errors', '√ 3 failures', 'API: 6 passed messages', '']) {
    const rows = sessionForCommand(cmd, text)
    assert.equal(rows[2].kind, 'unknown', text)
    assert.deepEqual(highlights(rows), [true, true, true, true])
  }
  assert.equal(sessionForCommand(cmd, 'FAIL as part of a log\n6 passed')[2].kind, 'pass')
  assert.equal(sessionForCommand(cmd, '✔ 2 errors\nnot ok 3 - refusal')[2].kind, 'fail')
  assert.equal(
    sessionForCommand(cmd, 'Test Files  1 failed | 2 passed (3)\nTests  6 passed (6)')[2].kind,
    'fail',
  )
  assert.equal(sessionForCommand(cmd, '5 passed\n1 failed\n5 passed')[2].kind, 'fail')
  assert.equal(sessionForCommand(cmd, 'Tests: 0 failed, 4 skipped')[2].kind, 'unknown')
  assert.equal(sessionForCommand('go test ./... | tail', 'ok \texample/pkg\t(cached)')[2].kind, 'pass')
  assert.equal(sessionForCommand('pytest | tail', '=== 1 failed, 5 passed in 0.12s ===')[2].kind, 'fail')
  assert.equal(sessionForCommand('./vendor/bin/phpunit | tail', 'OK (5 tests, 6 assertions)')[2].kind, 'pass')
  assert.equal(
    sessionForCommand('./vendor/bin/phpunit | tail', 'Tests: 5, Assertions: 6, Failures: 1.')[2].kind,
    'fail',
  )
})
test('a long stretch of empty lines preserves evidence on both sides', { timeout: 5000 }, () => {
  const out = '6 passing (10ms)\n' + '\n'.repeat(200000) + '1 failing'
  assert.equal(sessionForCommand('npx mocha | tail', out)[2].kind, 'fail')
  assert.equal(
    sessionForCommand('go test ./... | tail', 'ok example/a 0.01s\nFAIL example/b 0.02s')[2].kind,
    'fail',
  )
})
test('common invocation forms retain failure, repair and recovery', () => {
  const cases = [
    'npm test',
    'python -m unittest',
    'cd app && npm test',
    'CI=1 npm test',
    'timeout 60 npm test',
    'sudo make test',
    'npm ci && npm test',
    'bash -lc "npm test"',
    'powershell -Command "npm test"',
    'pnpm --filter web test',
    'npm --prefix web test',
    'npx --yes vitest run',
    'uv run python -m pytest',
    './node_modules/.bin/jest',
    'cd /repo/app; pytest -q',
    'make check',
    'deno test',
    'php artisan test',
    './vendor/bin/phpunit',
    'php vendor/bin/phpunit',
    'swift test',
    'ctest',
    'node tests/run.cjs',
    ['bash', '-lc', 'npm test'],
  ]
  for (const cmd of cases) {
    const clips = sessionForCommand(cmd)
    assert.equal(clips[2].kind, 'pass', String(cmd))
    assert.deepEqual(highlights(clips), [true, true, true, true], String(cmd))
  }
  const custom = sessionForCommand('custom-project-check --quiet')
  assert.equal(custom[2].kind, 'run')
  assert(highlights(custom)[2])
})
test('Claude Code task status cannot hide an explicit test failure', () => {
  const logs = [
    {
      type: 'assistant',
      message: {
        content: [{ type: 'tool_use', id: 'abc', name: 'Bash', input: { command: 'npm test | tail -10' } }],
      },
    },
    {
      type: 'user',
      message: {
        content: [
          {
            type: 'tool_result',
            tool_use_id: 'abc',
            is_error: false,
            content: [{ type: 'text', text: '1 failed, 4 passed' }],
          },
        ],
      },
    },
  ]
  assert.deepEqual(kinds(JSON.stringify(logs)), ['fail'])
})
test('masking covers additional local patterns and escaped home paths', () => {
  const { audit } = require('../web/core.js')
  const inputs = [
    'DB_PASSWORD=fakepass1',
    'AWS_SECRET_ACCESS_KEY=sample-value',
    '--password sample-value',
    '-----BEGIN ' + 'PRIVATE KEY-----\nfictional\n-----END ' + 'PRIVATE KEY-----',
    'eyJ' + 'x'.repeat(21) + '.' + 'y'.repeat(18) + '.' + 'z'.repeat(20),
    'AIza' + 'A'.repeat(32),
    'npm_' + 'Q'.repeat(30),
    'Authorization: Basic ' + 'eA'.repeat(14),
    'C:\\\\Users\\\\guest\\\\file.txt',
  ]
  for (const s of inputs) {
    const out = audit([{ kind: 'run', detail: s }])
    assert(out.hits.length > 0, s)
    assert(!out.masked[0].detail.includes('guest') && out.masked[0].detail.includes('[redacted]'))
  }
})

test('sample and auto cuts keep failures, edits and recovery in source order', () => {
  for (const zh of [false, true]) {
    const { clips } = decode(JSON.stringify(sample(zh)))
    assert.equal(clips.length, 10)
    assert.deepEqual(
      cut(clips, highlights(clips)).map((x) => x.kind),
      ['ask', 'edit', 'fail', 'edit', 'pass', 'pass', 'say'],
    )
  }
})

const { timeline } = require('../web/core.js')
test('PR Markdown defaults to selected event types even after adding captions or revealing the log', () => {
  const secret = 'fictional-secret-42'
  const rows = [
    { kind: 'ask', title: secret, detail: secret, path: secret, caption: secret, offset: 40050 },
    { kind: 'pass', command: 'npm test ' + secret, future: secret },
    { kind: 'fail', detail: 'never include this' },
    { kind: 'pass', command: 'go test ' + secret },
    { kind: secret, detail: secret },
  ]
  const flags = [true, true, false, true, true]
  const initial = structuredClone(rows)
  const basic = timeline(rows, flags)
  assert.equal(
    basic.markdown,
    [
      '### Coding session · 4 clips',
      '',
      '| Step | Event |',
      '| --- | --- |',
      '| 1 | Request |',
      '| 2–3 | Check passed |',
      '| 4 | Tool call |',
      '',
    ].join('\n'),
  )
  const expanded = timeline(rows, flags, { technical: true })
  assert.equal(expanded.lines.length, 4)
  assert.match(expanded.markdown, /npm test/)
  assert.match(expanded.markdown, /go test/)
  for (const result of [basic, expanded]) {
    assert.doesNotMatch(JSON.stringify(result), /fictional-secret|40050|never include this|Failure/)
  }
  assert.deepEqual(rows, initial)
})

test('technical PR timeline follows the cut, with only fixed labels in both languages', () => {
  for (const zh of [false, true]) {
    const { clips } = decode(JSON.stringify(sample(zh)))
    const { markdown, lines } = timeline(clips, highlights(clips), { technical: true, zh })
    assert.deepEqual(lines.map((x) => x.kind), ['ask', 'edit', 'fail', 'edit', 'pass', 'pass', 'say'])
    assert.deepEqual(lines.map((x) => x.tag), ['', '.ts', 'npm test', '.ts', 'npm test', 'Build', ''])
    assert.match(markdown, zh ? /编程会话 · 7 个片段/ : /Coding session · 7 clips/)
    assert.match(markdown, zh ? /操作失败/ : /Failure/)
    assert.doesNotMatch(markdown, /player|frames|test\.ts|6 passed|画面|src\/|\/home\//i)
    const pipeline = sessionForCommand('npm test -- private-name | tail', 'inconclusive')
    const result = timeline(pipeline, [false, false, true, false], { technical: true, zh })
    assert.equal(result.lines[0].kind, 'unknown')
    assert.match(result.markdown, zh ? /结果未知/ : /Result unknown/)
    assert.doesNotMatch(result.markdown, /passed|通过|private-name/i)
  }
})

test('PR captions mask matches before grouping and cannot introduce markup, links, pings or extra cells', () => {
  const unsafe = 'a@example.org\n| [x](https://bad) `code` <img src=x> @dev #7 &amp; \u202e'
  const rows = [
    { kind: 'edit', caption: unsafe, detail: 'do-not-share' },
    { kind: 'edit', caption: 'Different caption' },
    { kind: 'edit', caption: 'token=do-not-share' },
    { kind: 'edit', caption: 'secret=do-not-share' },
    { kind: 'edit', caption: 'omitted@example.com' },
  ]
  const flags = [true, true, true, true, false]
  const result = timeline(rows, flags, { captions: true })
  const { markdown, lines } = result
  assert.equal(result.matches, 3)
  assert.equal(lines.length, 3)
  assert.equal(lines[2].step, '3–4')
  assert.equal(lines[2].caption, '[redacted]')
  assert.match(lines[0].caption, /<img src=x>/)
  assert.doesNotMatch(JSON.stringify(result), /do-not-share|example\.org|omitted|\u202e/)
  assert.doesNotMatch(markdown, /[`@<>\[\]]|#7 |https:|&amp;/)
  assert.equal(markdown.trimEnd().split('\n').length, 7)
  for (const line of markdown.trimEnd().split('\n').slice(2)) {
    assert.equal(line.split('|').length, 5)
  }
  assert.equal(rows[0].caption, unsafe)
  assert.doesNotMatch(timeline(rows, flags).markdown, /redacted|Different/)
})

test('PR timeline preserves every selected step, including very long sessions', () => {
  const rows = Array.from({ length: maxClips }, (_, i) => ({ kind: i % 2 ? 'pass' : 'fail' }))
  const flags = rows.map(() => true)
  const long = timeline(rows, flags)
  assert.equal(long.lines.length, maxClips)
  assert.match(long.markdown, /\| 5000 \| Check passed \|\n$/)
  const once = timeline(rows, [true])
  assert.match(once.markdown, /1 clip\n/)
  assert.throws(() => timeline(rows, []), /empty/)
})
