// Only for a disposable test copy where reset is exported as resetForTest.
import { test, assert, mount, mockHost } from 'orca/testing'
import * as panel from './panel'
test('迟到的详情回复不能复活重置前的预览', async () => {
  let release!: () => void, ready!: () => void
  const started = new Promise<void>((resolve) => {
    ready = resolve
  })
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  const v = await mount(panel, {
    host: mockHost({
      requests: {
        vault: async (q) => {
          switch (q.action) {
            case 'home':
              return { message: '', roots: ['/demo/小舟'] }
            case 'history':
              return { message: '', options: ['1800000000000-manual-x'] }
            case 'preview':
              return {
                message: '',
                items: [{ path: 'SOUL.md', kind: '覆盖', memory: false }],
                token: 'one',
              }
            case 'detail':
              ready()
              await gate
              return { message: '过期响应', pages: 1, text: '旧文' }
            default:
              throw Error(q.action)
          }
        },
      },
    }),
  })
  await v.press({ text: '查看版本历史' })
  await v.press({ text: /手动/ })
  const pending = v.press({ text: '对比内容' })
  await started
  try {
    panel.resetForTest()
  } finally {
    release()
  }
  await pending
  assert.equal(v.find({ text: /过期响应|确认恢复/ }), null)
  assert(v.find({ text: '查看版本历史' }))
  assert.deepEqual([...v.errors, ...v.refusals, ...v.warnings], [])
  await v.unmount()
})
