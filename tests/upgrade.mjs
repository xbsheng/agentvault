import fs from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { execFileSync } from 'node:child_process'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'

test('模拟共用存储的格式兼容性：原包创建手动快照 → 新包读取、冲突重试和恢复 → 重启并从恢复前版本撤回', async (t) => {
  const home = fs.mkdtempSync(join(tmpdir(), 'av-upgrade-'))
  t.after(() => fs.rmSync(home, { recursive: true, force: true }))
  for (const k of Object.keys(process.env)) delete process.env[k]
  Object.assign(process.env, { HOME: home, PATH: home })
  const bot = join(home, 'demo'),
    file = join(bot, 'SOUL.md')
  fs.mkdirSync(bot)
  const write = (text) => fs.writeFileSync(file, text)
  const read = () => fs.readFileSync(file, 'utf8')
  let cfg, request
  async function start(v) {
    const zip = fileURLToPath(
      new URL('../AgentVault-' + v + '.zip', import.meta.url),
    )
    const hash = createHash('sha256').update(fs.readFileSync(zip)).digest('hex')
    if (v === '0.1.0')
      assert.equal(
        hash,
        '688f065e09563d4bb41d4800548377f480588c1022dc243c24843db6cc8a7d1d',
      )
    t.diagnostic(v + ' ' + hash)
    const dest = join(home, v)
    if (!fs.existsSync(dest))
      execFileSync('/usr/bin/unzip', ['-q', zip, '-d', dest])
    const { default: activate } = await import(
      join(dest, 'agentvault/src/worker.ts')
    )
    activate({
      storage: {
        get: (k) => {
          assert.equal(k, 'local-v1')
          return structuredClone(cfg)
        },
        set: (k, c) => {
          assert.equal(k, 'local-v1')
          cfg = structuredClone(c)
        },
      },
      panels: { handle: (_, fn) => (request = fn) },
    })
  }
  const ask = (action, extra = {}) => request({ action, bot, ...extra })
  const ok = async (...args) => {
    const r = await ask(...args)
    assert(!r.error, r.message)
    return r
  }
  await start('0.1.0')
  write('快照原件\n')
  await ok('add')
  await ok('backup', { roots: [bot] })
  const old = structuredClone(cfg),
    version = (await ok('history')).options[0]
  await start('0.1.1')
  assert.equal((await ok('home')).device, old.device)
  assert.deepEqual((await ok('history')).options, [version])
  write('修改版')
  const p = await ok('preview', { version })
  const confirm = { review: true, paths: ['SOUL.md'], token: p.token }
  write('并发编辑')
  assert.equal((await ask('confirm', confirm)).invalid, true)
  assert.equal(read(), '并发编辑')
  assert.equal(
    (await ask('detail', { token: p.token, index: 0 })).invalid,
    true,
  )
  await assert.rejects(ok('confirm', confirm))
  const q = await ok('preview', { version })
  assert.notEqual(p.token, q.token)
  await assert.rejects(ok('confirm', confirm))
  assert(
    (await ok('detail', { token: q.token, index: 0 })).lines.some(
      (l) => l.sign === '-' && l.text === '并发编辑',
    ),
  )
  confirm.token = q.token
  const results = await Promise.all([
    ask('confirm', confirm),
    ask('confirm', confirm),
  ])
  assert.equal(results.filter((x) => !x.error).length, 1)
  assert.equal((await ask('confirm', confirm)).invalid, true)
  assert.equal(read(), '快照原件\n')
  await start('0.1.1')
  const versions = (await ok('history')).options
  assert.equal(versions.length, 2)
  const before = versions.find((x) => x.includes('-before-'))
  const rollback = await ok('preview', { version: before })
  await ok('confirm', { ...confirm, token: rollback.token })
  assert.equal(read(), '并发编辑')
  assert.deepEqual(cfg, old)
  t.diagnostic('原件、并发版、撤回后文件均逐字一致，双击提交仅写入一次')
})
