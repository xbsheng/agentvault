// Run in a temporary copy under "src", with an empty, disposable HOME.
import { test, assert, mount, mountWorker } from 'orca/testing'
import * as fs from 'node:fs'
import { join } from 'node:path'
import { homedir } from 'node:os'
import * as panel from './panel'
import * as worker from './worker'

test('面板 → 工作进程 → 临时磁盘：发现、登记、备份、取消、冲突、刷新、恢复和撤回', async () => {
  const home = homedir()
  assert(
    home.startsWith('/tmp/') && fs.existsSync(join(home, '.av-disposable')),
  )
  const root = join(home, '.orca/bots/小舟'),
    file = join(root, 'SOUL.md')
  fs.mkdirSync(root, { recursive: true })
  const write = (t: string) => fs.writeFileSync(file, t)
  const read = () => fs.readFileSync(file, 'utf8')
  write('快照原件。\n')
  const w = await mountWorker(worker)
  const v = await mount(panel, { host: w.host })
  const snapshot = () => v.press({ text: '全部快照' })
  const preview = async (source: RegExp) => {
    await v.press({ text: '查看版本历史' })
    await v.press({ text: source })
    await v.press({ text: '对比内容' })
  }
  const commit = async () => {
    await v.toggle({ label: /覆盖/ })
    await v.toggle({ label: /已暂停/ })
    await v.press({ text: /确认恢复/ })
  }
  await v.toggle({ label: /小舟/ })
  await v.press({ text: /确认登记所选/ })
  assert(!fs.existsSync(join(home, '.agentvault-v1')))
  await snapshot()
  write('临时改动。\n')
  await preview(/手动/)
  await v.press({ text: '取消' })
  assert.equal(read(), '临时改动。\n')
  await preview(/手动/)
  write('并发修改。\n')
  await commit()
  assert.equal(read(), '并发修改。\n')
  assert.equal(v.find({ text: /确认恢复/ }), null)
  assert(v.find({ text: /旧预览已失效/ }))
  await v.press({ text: '重新预览' })
  assert(v.find({ text: /并发修改/ }))
  assert.equal(v.valueOf({ label: /覆盖/ }), false)
  assert(v.find({ text: /确认恢复/ })?.disabled)
  await commit()
  assert.equal(read(), '快照原件。\n')
  await preview(/恢复前/)
  await commit()
  assert.equal(read(), '并发修改。\n')
  assert.deepEqual(
    [...v.errors, ...v.warnings, ...w.refusals, ...v.refusals],
    [],
  )
  await v.unmount()
  await w.deactivate()
})
