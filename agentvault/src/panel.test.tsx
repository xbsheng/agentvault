import { assert, mockHost, mount, test } from 'orca/testing'
import * as panel from './panel'
test('目录登记、历史、选择与确认', async () => {
  const root = '/demo/阿澈'
  let confirmed = false
  const host = mockHost({
    requests: {
      vault: (q) => {
        switch (q.action) {
          case 'home':
            return { message: '', roots: [] }
          case 'add':
            return { message: '成功', roots: [root] }
          case 'history':
            return { message: '历史', options: ['1800000000000-manual-x'] }
          case 'preview':
            return {
              message: '预览',
              token: 'abc',
              items: [
                { path: 'SOUL.md', memory: false, kind: '覆盖' },
                { path: 'MEMORY.md', memory: true, kind: '新增' },
              ],
            }
          case 'detail':
            return { message: '', pages: 1, text: '内容示例' }
          case 'confirm':
            assert.deepEqual(q.paths, ['SOUL.md'])
            confirmed = true
            return { message: '成功' }
          default:
            throw Error(q.action)
        }
      },
    },
  })
  const view = await mount(panel, { host })
  await view.type({ label: 'Bot 根目录' }, root)
  await view.press({ text: '登记目录' })
  await view.press({ text: '查看版本历史' })
  await view.press({ text: /手动/ })
  await view.press({ text: /全选变更/ })
  await view.press({ text: '对比内容' })
  await view.toggle({ label: /已暂停/ })
  await view.press({ text: /确认恢复/ })
  assert.equal(confirmed, true)
  assert.deepEqual(view.errors, [])
  assert.deepEqual(view.warnings, [])
  assert.deepEqual(view.refusals, [])
  await view.unmount()
})

test('冲突清空两次确认，刷新同一版本和差异，重新选择后才可提交', async () => {
  const version = '1800000000000-before-' + 'a'.repeat(64) + '.json'
  let previews = 0,
    commits = 0
  const host = mockHost({
    requests: {
      vault: (q) => {
        switch (q.action) {
          case 'home':
            return { message: '', roots: ['/demo/Bot'] }
          case 'history':
            return { message: '历史', options: [version] }
          case 'preview':
            assert.equal(q.version, version)
            return {
              message: '预览',
              token: 'plan' + ++previews,
              items: [{ path: 'MEMORY.md', memory: true, kind: '新增' }],
            }
          case 'detail':
            assert.equal(q.token, 'plan' + previews)
            return {
              message: '',
              pages: 1,
              lines: [
                { sign: '-', text: previews === 1 ? '原文' : '并发编辑' },
                { sign: '+', text: '旧版内容' },
              ],
            }
          case 'confirm':
            assert.equal(q.token, 'plan' + previews)
            assert.deepEqual(q.paths, ['MEMORY.md'])
            assert(q.review && q.forget)
            return ++commits === 1
              ? {
                  error: true,
                  invalid: true,
                  message: '文件已变化，请重新预览',
                }
              : { message: '完成恢复' }
          default:
            throw Error(q.action)
        }
      },
    },
  })
  const v = await mount(panel, { host })
  assert.equal(v.valueOf({ label: /启用 GitHub/ }), false)
  await v.press({ text: '查看版本历史' })
  await v.press({ text: /恢复前/ })
  assert(v.find({ text: /2027-01-/ }))
  await v.press({ text: '审阅记忆' })
  const select = { label: /新增/ },
    review = { label: /已暂停/ },
    forget = { label: /已核对/ },
    confirm = { text: /确认恢复/ }
  for (const t of [select, review, forget]) await v.toggle(t)
  await v.press(confirm)
  assert.equal(v.find(confirm), null)
  assert.equal(v.find(review), null)
  assert.equal(v.find({ text: /原文/ }), null)
  await v.press({ text: '重新预览' })
  assert(v.find({ text: /并发编辑/ }))
  assert.equal(v.valueOf(select), false)
  assert.equal(v.find(review)?.props.checked, false)
  assert(v.find(confirm)?.disabled)
  await v.toggle(select)
  assert.equal(v.valueOf(forget), false)
  await v.toggle(review)
  assert(v.find(confirm)?.disabled)
  await v.toggle(forget)
  await v.press(confirm)
  assert.equal(commits, 2)
  assert(v.find({ text: '完成恢复' }))
  assert.deepEqual([...v.errors, ...v.warnings, ...v.refusals], [])
  await v.unmount()
})
test('候选默认不选，刷新清空选择，登记不触发备份', async () => {
  const path = '/demo/小舟'
  const actions: string[] = []
  const v = await mount(panel, {
    host: mockHost({
      requests: {
        vault: (q) => {
          actions.push(q.action)
          if (q.action === 'enroll') {
            assert.deepEqual(q.roots, [path])
            assert(q.review)
            return { message: '已登记', roots: [path], candidates: [] }
          }
          return { message: '', roots: [], candidates: [path] }
        },
      },
    }),
  })
  const enroll = { text: /确认登记所选/ }
  assert(v.find(enroll)?.disabled)
  await v.toggle({ label: path })
  await v.press({ text: '刷新候选' })
  assert(v.find(enroll)?.disabled)
  await v.toggle({ label: path })
  await v.press(enroll)
  assert(v.find({ text: '全部快照' }))
  assert.deepEqual(actions, ['home', 'discover', 'enroll'])
  assert.deepEqual([...v.errors, ...v.warnings, ...v.refusals], [])
  await v.unmount()
})
