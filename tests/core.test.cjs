const test = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
const fs = require('node:fs')
const { decode, cut, highlights, clock, maxRecords, maxClips } = require('../web/core.js')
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
  const result = JSON.stringify(require('../web/core.js').summary(rows, chosen))
  assert(result.includes('npm test') && result.includes('.ts') && result.includes('1 failed'))
  assert(!/private-name|example.org|sk-|sample\.ts/.test(result))
  const { masked, hits } = require('../web/core.js').audit(cut(rows, chosen, true))
  assert.deepEqual(new Set(hits.map((x) => x.type)), new Set(['key', 'email', 'home']))
  assert(!/sk-|example.org|Users|\/home\/|token=/.test(JSON.stringify(masked)))
  assert(rows[0].detail.includes('sk-'))
  assert(!JSON.stringify(hits).includes('private-name'))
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
