import fs from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { test, after } from 'node:test'
import activate from '../agentvault/src/worker.ts'
import {
  archive,
  allowed,
  content,
  scan,
  validate,
  restore,
  hash,
  register,
} from '../agentvault/src/core.ts'
const home = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), 'av-test-')))
after(() => fs.rmSync(home, { recursive: true, force: true }))
const a = join(home, 'A'),
  b = join(home, 'B'),
  repo = 'demo/vault',
  git = join(home, 'repo'),
  base = join(home, '.agentvault-v1')
for (const k of Object.keys(process.env)) delete process.env[k]
Object.assign(process.env, {
  HOME: home,
  PATH: home,
  REPO: git,
  GIT_CONFIG_NOSYSTEM: '1',
})
fs.writeFileSync(
  join(home, 'gh'),
  '#!' +
    process.execPath +
    '\n' +
    fs.readFileSync(new URL('./mock-gh.cjs', import.meta.url)),
  { mode: 0o700 },
)
execFileSync('/usr/bin/git', ['init', '-q', git])
const write = (p, t) => fs.writeFileSync(p, t),
  read = (p) => fs.readFileSync(p, 'utf8')
for (const root of [a, b]) {
  fs.mkdirSync(join(root, 'memory'), { recursive: true })
  write(join(root, 'SOUL.md'), '示例角色')
  write(join(root, 'MEMORY.md'), '模拟记忆')
  write(join(root, 'memory', 'day.md'), '日记')
}
const skill = join(a, 'skills', 'demo')
fs.mkdirSync(skill, { recursive: true })
write(join(skill, 'SKILL.md'), '# demo')
write(join(skill, 'script.py'), 'raise Exception("must never run")')
write(join(skill, '.env'), 'secret=foo')
write(join(skill, 'credentials.json'), '{}')
write(join(a, 'memory', 'ignored.log'), 'log')
let cfg, call
activate({
  storage: { get: () => cfg, set: (_, v) => (cfg = v) },
  panels: { handle: (_, fn) => (call = fn) },
})
const ask = (action, extra = {}) => call({ action, bot: a, repo, ...extra })
async function ok(...args) {
  const r = await ask(...args)
  assert(!r.error, r.message)
  return r
}
async function fail(...args) {
  assert.equal((await ask(...args)).error, true)
}
let version
test('仅显式登记，选定和批量快照，排除凭证及运行时文件', async () => {
  await fail('backup', { roots: [a] })
  await fail('add', { bot: home })
  await ok('add')
  await ok('add', { bot: b })
  await ok('backup', { roots: [a] })
  assert.equal((await ok('history', { bot: b })).options.length, 0)
  version = (await ok('history')).options[0]
  await ok('backup', { roots: [a, b] })
  const files = archive(base, a, cfg.key).load(version)
  assert.equal(files.length, 5)
  assert.equal(fs.statSync(base).mode & 0o777, 0o700)
  assert.equal(fs.statSync(join(base, hash(a), version)).mode & 0o777, 0o600)
})
test('预览令牌、冲突、遗忘二次确认及恢复前版本', async () => {
  const soul = join(a, 'SOUL.md'),
    mem = join(a, 'MEMORY.md')
  write(soul, '变更')
  fs.unlinkSync(mem)
  let { token } = await ok('preview', { version })
  const args = { review: true, paths: ['SOUL.md'] }
  await fail('confirm', { ...args, token: 'invalid' })
  write(soul, '并发编辑')
  await fail('confirm', { ...args, token })
  assert.equal(read(soul), '并发编辑')
  token = (await ok('preview', { version })).token
  await ok('confirm', { ...args, token })
  assert.equal(read(soul), '示例角色')
  assert(!fs.existsSync(mem))
  const vault = archive(base, a, cfg.key)
  assert(
    vault
      .load(vault.list().find((x) => x.includes('before')))
      .some((e) => content(e) === '并发编辑'),
  )
  token = (await ok('preview', { version })).token
  await fail('confirm', { token, review: true, paths: ['MEMORY.md'] })
  assert(!fs.existsSync(mem))
  const p = await ok('preview', { version })
  await ok('detail', {
    token: p.token,
    index: p.items.findIndex((e) => e.memory),
  })
  await ok('confirm', {
    token: p.token,
    paths: ['MEMORY.md'],
    review: true,
    forget: true,
  })
  assert.equal(read(mem), '模拟记忆')
  write(mem, '新事实')
  const q = await ok('preview', { version })
  await ok('detail', {
    token: q.token,
    index: q.items.findIndex((e) => e.memory),
  })
  await fail('confirm', {
    token: q.token,
    paths: ['MEMORY.md'],
    review: true,
    forget: true,
  })
  assert.equal(read(mem), '新事实')
  write(mem, '模拟记忆')
})
test('批量写入异常回滚，冲突内容不被回滚覆盖', () => {
  const current = scan(b).files,
    target = structuredClone(current)
  for (const e of target)
    e.data = Buffer.from('模拟记忆\n改动').toString('base64')
  let n = 0
  assert.throws(
    () =>
      restore(
        b,
        base,
        cfg.key,
        current,
        target,
        target.map((e) => e.path),
        () => {
          if (++n === 2) throw Error()
        },
      ),
    /已回滚/,
  )
  assert.deepEqual(scan(b).files, current)
  assert.throws(
    () =>
      restore(b, base, cfg.key, current, target, ['SOUL.md'], () => {
        write(join(b, 'SOUL.md'), '外部编辑')
        throw Error()
      }),
    /回滚遇到冲突/,
  )
  assert.equal(read(join(b, 'SOUL.md')), '外部编辑')
})
test('路径穿越、符号链接、硬链接、秘密、跨 Bot 与篡改快照', async () => {
  for (const p of [
    '../SOUL.md',
    'memory/../x.md',
    'skills/x/.git/config',
    'skills/x/node_modules/a.js',
    'skills/x/C:\\x.js',
    'memory/.dreams/x.md',
    'skills/x/dist/a.ts',
    '/SOUL.md',
  ])
    assert(!allowed(p), p)
  const link = join(b, 'memory', 'link.md')
  fs.symlinkSync(join(a, 'SOUL.md'), link)
  assert.throws(() => scan(b))
  fs.unlinkSync(link)
  fs.linkSync(join(a, 'SOUL.md'), link)
  assert.throws(() => scan(b))
  fs.unlinkSync(link)
  write(link, 'password = sensitive')
  assert.throws(() => scan(b))
  fs.unlinkSync(link)
  assert.throws(() => register(join(home, '..', 'absent'), base))
  await fail('preview', { version: '../' + version })
  const snap = join(base, hash(a), version)
  fs.copyFileSync(snap, join(base, hash(b), version))
  await fail('preview', { version, bot: b })
  write(snap, '[]')
  await fail('preview', { version })
})
test('私有性复核、强制审核、临时 Git 提交、跨 Bot 导入和篡改拒绝', async () => {
  const make = () => ok('publish', { skill: 'demo' })
  write(join(skill, 'copy.txt'), '模拟记忆')
  await fail('publish', { skill: 'demo' })
  fs.unlinkSync(join(skill, 'copy.txt'))
  const args = (p) => ({
    token: p.token,
    paths: p.items.map((e) => e.path),
    review: true,
  })
  const review = async (p, bot) => {
    for (const index of p.items.keys())
      await ok('detail', { token: p.token, index, bot })
  }
  process.env.PUBLIC = 'yes'
  await fail('publish', { skill: 'demo' })
  delete process.env.PUBLIC
  let p = await make()
  await fail('confirm', args(p))
  p = await make()
  await review(p, a)
  process.env.PUBLIC = 'yes'
  await fail('confirm', args(p))
  delete process.env.PUBLIC
  assert(!fs.existsSync(join(git, 'agentvault-v1')))
  p = await make()
  await review(p, a)
  await ok('confirm', args(p))
  const device = (await ok('devices')).options[0],
    name = (await ok('packages', { device })).options[0]
  const file = join(git, 'agentvault-v1', device, name)
  assert(JSON.parse(read(file)).every((e) => e.path.startsWith('skills/demo/')))
  assert.equal(
    execFileSync('/usr/bin/git', ['-C', git, 'rev-list', '--count', 'HEAD'])
      .toString()
      .trim(),
    '1',
  )
  const req = { device, version: name, bot: b }
  const imp = await ok('import', req)
  assert(!fs.existsSync(join(b, 'skills')))
  await review(imp, b)
  await ok('confirm', { ...args(imp), bot: b })
  assert.equal(
    read(join(b, 'skills/demo/script.py')),
    read(join(skill, 'script.py')),
  )
  await fail('import', req)
  write(file, '[]')
  await fail('import', req)
  for (const path of [
    'MEMORY.md',
    'skills/x/MEMORY.md',
    'skills/x/../SKILL.md',
  ])
    assert.throws(() => validate([{ path, data: '' }], true))
})

test('发现只查约定目录一级元数据，拒绝链接、越界、重复、未确认及候选替换', async () => {
  const parent = join(home, '.orca', 'bots'),
    candidate = join(parent, '小舟')
  const make = (name) => {
    const p = join(parent, name)
    fs.mkdirSync(p, { recursive: true })
    return p
  }
  make('小舟')
  write(join(candidate, 'SOUL.md'), 'password = not-read')
  write(join(make('nested/child'), 'MEMORY.md'), '模拟记忆')
  fs.symlinkSync(a, join(parent, 'linked'))
  fs.symlinkSync(join(a, 'SOUL.md'), join(make('bad'), 'SOUL.md'))
  write(join(parent, 'bad', 'MEMORY.md'), '角色')
  fs.linkSync(join(a, 'SOUL.md'), join(make('hard'), 'SOUL.md'))
  const old = structuredClone(cfg)
  const orig = fs.readSync
  fs.readSync = () => {
    throw Error('禁止读取内容')
  }
  try {
    assert.deepEqual((await ok('home')).candidates, [candidate])
  } finally {
    fs.readSync = orig
  }
  await fail('backup', { roots: [candidate] })
  await fail('enroll', { roots: [candidate] })
  for (const roots of [
    [a],
    [candidate, candidate],
    [candidate, join(parent, 'bad')],
    [candidate, home],
    [],
  ])
    await fail('enroll', { roots, review: true })
  fs.renameSync(candidate, join(parent, 'other'))
  fs.symlinkSync(a, candidate)
  await fail('enroll', { roots: [candidate], review: true })
  fs.unlinkSync(candidate)
  fs.renameSync(join(parent, 'other'), candidate)
  fs.renameSync(parent, parent + '-old')
  fs.symlinkSync(parent + '-old', parent)
  assert.deepEqual((await ok('discover')).candidates, [])
  fs.unlinkSync(parent)
  fs.renameSync(parent + '-old', parent)
  assert.deepEqual(cfg, old)
  const result = await ok('enroll', { roots: [candidate], review: true })
  assert.deepEqual(result.candidates, [])
  assert.deepEqual(result.roots, [a, b, candidate])
  assert(!fs.existsSync(join(base, hash(candidate))))
  await fail('backup', { roots: [candidate] })
  write(join(candidate, 'SOUL.md'), '小舟')
  await ok('backup', { roots: [candidate] })
  assert.equal((await ok('history', { bot: candidate })).options.length, 1)
})
test('中文行对齐、空文件、末尾换行、超限降级及记忆逐页保护', async () => {
  const { compare } = await import('../agentvault/src/diff.ts')
  assert.deepEqual(
    compare('甲\n删\n乙', '甲\n添\n乙').map((x) => x.sign),
    [' ', '-', '+', ' '],
  )
  assert.deepEqual(
    compare('甲', '甲\n').map((x) => x.sign),
    ['-', '+'],
  )
  assert.equal(compare(undefined, '')[0].text, '（不存在）')
  assert.equal(compare('中'.repeat(12001), '短'), undefined)
  assert.equal(compare('甲\n'.repeat(161), '短'), undefined)
  const root = join(home, 'pages'),
    mem = join(root, 'MEMORY.md')
  fs.mkdirSync(root)
  const text = '中文😀'.repeat(5000)
  write(mem, text)
  await ok('add', { bot: root })
  await ok('backup', { roots: [root] })
  fs.unlinkSync(mem)
  const p = await ok('preview', {
    bot: root,
    version: (await ok('history', { bot: root })).options[0],
  })
  const args = {
    bot: root,
    token: p.token,
    review: true,
    forget: true,
    paths: ['MEMORY.md'],
    index: 0,
  }
  const first = await ok('detail', args)
  assert(first.pages > 1 && !first.lines)
  await fail('confirm', args)
  let full = first.text
  for (let page = 1; page < first.pages; page++) {
    const r = await ok('detail', { ...args, page })
    full += r.text
  }
  assert(full.endsWith(text))
  await ok('confirm', args)
  assert.equal(read(mem), text)
})

test('过期预览和被替换的预览不能提交，失败刷新也不恢复旧计划', async () => {
  const root = join(home, 'pages')
  const version = (await ok('history', { bot: root })).options.find((x) =>
    x.includes('-manual-'),
  )
  const preview = () => ok('preview', { bot: root, version })
  const p = await preview(),
    now = Date.now
  try {
    Date.now = () => now() + 601000
    assert.equal(
      (await ask('detail', { bot: root, token: p.token, index: 0 })).invalid,
      true,
    )
  } finally {
    Date.now = now
  }
  const next = await preview()
  assert.equal(
    (await ask('detail', { bot: root, token: p.token, index: 0 })).invalid,
    true,
  )
  await fail('preview', { bot: root, version: 'invalid' })
  assert.equal(
    (await ask('detail', { bot: root, token: next.token, index: 0 })).invalid,
    true,
  )
})
