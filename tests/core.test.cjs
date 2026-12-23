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
    row({ type: 'function_call', name: 'exec_command', arguments: '{"cmd":"run test"}', call_id: id })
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
