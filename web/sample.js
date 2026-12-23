'use strict'
function sampleData(zh = false) {
  const t = (en, cn) => (zh ? cn : en)
  const list = [
    [
      'ask',
      t('Restore the last frame', '找回最后一帧'),
      t(
        'Dragging to the very end of our video player shows a blank frame. Fix it and add a regression test.',
        '把视频进度条拖到最右端时，画面会变空白。请修复并补充回归测试。',
      ),
    ],
    [
      'read',
      t('Inspect the player', '检查播放器'),
      '$ rg "frameAt" src\nsrc/player.ts:18    export function frameAt(t, frames) {\nsrc/view.ts:77      const frame = frameAt(time, frames)',
      'src/player.ts',
    ],
    [
      'say',
      t('Check the range boundary', '检查下标边界'),
      t(
        'At 100% the index equals the array length. I’ll reproduce it with a three-frame clip.',
        '进度达到 100% 时，下标会等于数组长度。我会用一段只有三帧的视频来复现。',
      ),
    ],
    [
      'edit',
      t('Reproduce the edge case', '复现边界情况'),
      "  describe('frameAt', () => {\n+   it('keeps the final frame', () => {\n+     const frames = ['A', 'B', 'C']\n+     expect(frameAt(1, frames)).toBe('C')\n+   })\n  })",
      'test/player.test.ts',
    ],
    [
      'fail',
      t('The last frame is missing', '测试失败：最后一帧丢失'),
      "$ npm test -- player\n\nFAIL  test/player.test.ts\n× keeps the final frame\n\n- Expected: 'C'\n+ Received: undefined\n\n  1 failed  ·  5 passed",
    ],
    [
      'read',
      t('Trace the frame index', '定位帧下标'),
      '  export function frameAt(t, frames) {\n    const progress = clamp(t, 0, 1)\n    const i = Math.floor(progress * frames.length)\n    return frames[i]\n  }',
      'src/player.ts',
    ],
    [
      'edit',
      t('Clamp the frame index', '限制帧下标范围'),
      '@@ frameAt(t, frames) @@\n  export function frameAt(t, frames) {\n    const progress = clamp(t, 0, 1)\n-   const i = Math.floor(progress * frames.length)\n+   const i = Math.min(\n+     Math.floor(progress * frames.length),\n+     frames.length - 1\n+   )\n    return frames[i]\n  }',
      'src/player.ts',
    ],
    [
      'pass',
      t('All six tests pass', '六项测试全部通过'),
      '$ npm test -- player\n\nPASS  test/player.test.ts\n✓ keeps the final frame\n✓ clamps negative time\n✓ accepts a single frame\n\n  6 passed · 0 failed',
    ],
    [
      'pass',
      t('Build the player', '构建播放器'),
      '$ npm run build\n\n  32 modules transformed\n  dist/index.html      1.8 kB\n  dist/player.js      12.4 kB\n\n✓ built in 420ms',
    ],
    [
      'say',
      t('Ready for review', '等待审阅'),
      t(
        'The last frame now stays visible at 100%. The regression test and production build both pass.',
        '视频进度达到 100% 时能正常显示最后一帧，回归测试和生产构建均已通过。',
      ),
    ],
  ]
  return list.map(([kind, title, detail, path], i) => ({
    kind,
    title,
    detail,
    path,
    time: [0, 4300, 16000, 32000, 52000, 65000, 81000, 113000, 120000, 126000][i],
  }))
}
if (typeof module !== 'undefined') module.exports = sampleData
