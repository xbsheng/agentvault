import * as fs from 'node:fs'
import { join, resolve, isAbsolute, dirname, parse, sep } from 'node:path'
import { createHash, createHmac, randomUUID } from 'node:crypto'

export type Entry = { path: string; data: string }
export type State = Entry[]
export const hash = (v: string) => createHash('sha256').update(v).digest('hex')
export function ensure(ok: unknown, msg = '数据无效或超出限制'): asserts ok {
  if (!ok) throw Error(msg)
}
export const isSkill = (p: string) => p.startsWith('skills/')
export const isMemory = (p: string) =>
  p === 'MEMORY.md' || p.startsWith('memory/')
const reserved =
  /^(?:AGENTS|CLAUDE|bot\.json|node_modules|target|dist|build|coverage|tmp|temp|out|logs?|cache|vendor|venv|__pycache__|generated|runtime|sessions?|state|auth|secrets?|credentials?|tokens?|cookies?|config|settings|history|debug|private|passwords?|env|id_rsa|nul|con|prn|aux|com\d|lpt\d)(?:[._-]|$)|(?:\.min\.|\.generated\.|-lock\.|\.lock$|\.map$|\.log$|\.bak$|\.pem$|\.key$|\.env$|\.sqlite)/i
const part = (s: string) =>
  !/(?:^|[._-])(?:api[_-]?keys?|tokens?|secrets?|credentials?|passwords?|auth|cookies?|keyring|keystore|\.env)(?:[._-]|$)/i.test(
    s,
  ) &&
  /^[\p{L}\p{N}_-][\p{L}\p{N} ._-]{0,89}$/u.test(s) &&
  !/[. ]$/.test(s) &&
  !reserved.test(s)
export function allowed(p: string) {
  const a = p.split('/')
  return (
    p.length <= 240 &&
    a.length <= 10 &&
    a.every(part) &&
    (p === 'SOUL.md' ||
      p === 'MEMORY.md' ||
      (a[0] === 'memory' && a.length >= 2 && p.endsWith('.md')) ||
      (a[0] === 'skills' &&
        a.length >= 3 &&
        /\.(md|txt|csv|json|yaml|yml|toml|py|js|ts|mjs|sh|css|html|xml|svg|png|jpg|jpeg|webp|gif)$/i.test(
          p,
        )))
  )
}
const secret =
  /(?:AIza[\w-]{30}|eyJ[\w-]{8,}\.eyJ[\w-]{8,}\.[\w-]+|gh[opusr]_[\w-]{8,}|glpat-[\w-]{8,})|-----BEGIN [^-]*PRIVATE KEY|(?:gh[pousr]_|github_pat_|sk-(?:proj-)?|AKIA|xox[baprs]-)[\w-]{8,}|(?:password|passwd|secret|token|api[ _-]?key|authorization|密钥|密码)["']?\s*[:=]\s*\S|bearer\s+\S+|:\/\/[^\s/]+:[^\s/]+@/i
export function content(e: Entry, sharing = false) {
  ensure(allowed(e.path) && typeof e.data === 'string')
  const b = Buffer.from(e.data, 'base64')
  ensure(b.length <= 512 * 1024 && b.toString('base64') === e.data)
  const t = b.toString()
  ensure(!secret.test(t) && !secret.test(e.path), '检测到疑似凭证，已阻止操作')
  if (/\.(png|jpe?g|webp|gif)$/i.test(e.path)) {
    ensure(!sharing, '共享仅支持可审阅的文本')
    return null
  }
  ensure(
    Buffer.from(t).equals(b) &&
      !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/.test(
        t,
      ),
    '文本编码或控制字符不安全',
  )
  return t
}
export function validate(files: State, sharing = false) {
  ensure(
    Array.isArray(files) &&
      files.length <= 300 &&
      JSON.stringify(files).length <= 12 * 1024 * 1024,
  )
  const seen = new Set<string>()
  for (const e of files) {
    ensure(
      e &&
        typeof e.path === 'string' &&
        Object.keys(e).sort().join() === 'data,path',
    )
    content(e, sharing)
    const k = e.path.normalize().toLowerCase()
    ensure(!seen.has(k))
    seen.add(k)
    if (isSkill(e.path))
      ensure(
        files.some(
          (x) =>
            x.path === e.path.split('/').slice(0, 2).join('/') + '/SKILL.md',
        ),
        '技能缺少 SKILL.md',
      )
    if (sharing)
      ensure(
        isSkill(e.path) &&
          e.path.split('/')[1] === files[0].path.split('/')[1] &&
          !/\/(?:soul|memory|user|identity|agents)(?:\/|\.md$)/i.test(e.path) &&
          e.path.split('/')[2] !== 'memory',
      )
  }
  if (sharing)
    ensure(
      files.length > 0 &&
        files.length <= 40 &&
        JSON.stringify(files).length <= 64000,
      '一次只共享一个小型文本技能（编码后 ≤ 64 KB）',
    )
  return files
}
function stat(p: string) {
  return fs.lstatSync(p, { throwIfNoEntry: false })
}
export function directory(p: string, create = false) {
  ensure(
    !/[\x00-\x1f\u202a-\u202e\u2066-\u2069]/.test(p) &&
      isAbsolute(p) &&
      resolve(p) === p &&
      !p.startsWith('//') &&
      !p.startsWith('\\\\') &&
      p !== parse(p).root,
    '请输入规范的本地绝对路径',
  )
  let here = parse(p).root
  for (const name of p.slice(here.length).split(sep)) {
    here = join(here, name)
    if (create && !stat(here)) fs.mkdirSync(here, { mode: 0o700 })
    ensure(stat(here)?.isDirectory(), '目录不存在或含链接')
  }
}
export function register(p: string, vault: string) {
  ensure(p.length <= 450)
  directory(p)
  ensure(
    ![p, vault].some((x, i) =>
      ([vault, p][i] + sep).toLowerCase().startsWith((x + sep).toLowerCase()),
    ),
    'Bot 与备份库不能嵌套',
  )
  ensure(
    ['SOUL.md', 'MEMORY.md'].some((s) => stat(join(p, s))?.isFile()),
    '请选择含 SOUL.md 或 MEMORY.md 的 Bot 根目录',
  )
  return p
}
function read(p: string, max: number) {
  directory(dirname(p))
  const s = stat(p)
  ensure(
    s && s.isFile() && s.nlink === 1 && s.size <= max,
    '拒绝链接、非常规或过大文件',
  )
  const fd = fs.openSync(
    p,
    fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0),
  )
  try {
    const now = fs.fstatSync(fd)
    ensure(now.ino === s.ino && now.dev === s.dev && now.size === s.size)
    const b = Buffer.alloc(s.size)
    ensure(fs.readSync(fd, b) === b.length)
    return b
  } finally {
    fs.closeSync(fd)
  }
}
export function ensureNewSkill(root: string, files: State) {
  const name = validate(files, true)[0].path.split('/')[1]
  const skills = join(root, 'skills')
  directory(root)
  if (stat(skills)) {
    directory(skills)
    ensure(
      !fs
        .readdirSync(skills)
        .some(
          (x) => x.normalize().toLowerCase() === name.normalize().toLowerCase(),
        ),
      '已有同名技能目录，拒绝合并',
    )
  }
}

export function reviewSkill(files: State, name: string) {
  const skill = validate(
    files.filter((e) => e.path.startsWith('skills/' + name + '/')),
    true,
  )
  const privateTexts = files
    .filter((e) => !isSkill(e.path))
    .map((e) => content(e)!.trim())
    .filter(Boolean)
  for (const e of skill) {
    const text = content(e, true)!
    ensure(
      !privateTexts.some(
        (raw) => text.trim() === raw || (raw.length >= 4 && text.includes(raw)),
      ),
      '技能含本机角色或记忆原文，拒绝上传',
    )
  }
  return skill
}

export function scan(root: string) {
  directory(root)
  let skipped = 0,
    total = 0,
    visited = 0
  const files: State = []
  function visit(rel: string) {
    ensure(++visited <= 6000, '目录过大')
    const p = join(root, rel),
      s = stat(p)
    if (!s) return
    if (s.isSymbolicLink()) throw Error('发现符号链接，已停止')
    if (s.isDirectory()) {
      const a = rel.split('/')
      if (
        !['memory', 'skills'].includes(a[0]) ||
        !a.every(part) ||
        a.length >= 10
      )
        return
      if (
        a[0] === 'skills' &&
        a.length === 2 &&
        !stat(join(p, 'SKILL.md'))?.isFile()
      ) {
        skipped++
        return
      }
      directory(p)
      for (const name of fs.readdirSync(p).sort()) visit(rel + '/' + name)
    } else if (allowed(rel)) {
      ensure(
        (total += s.size) <= 8 * 1024 * 1024 && files.length < 300,
        'Bot 超出容量限制',
      )
      const e = { path: rel, data: read(p, 512 * 1024).toString('base64') }
      content(e)
      files.push(e)
    } else skipped++
  }
  for (const n of ['SOUL.md', 'MEMORY.md', 'memory', 'skills']) visit(n)
  return { files: validate(files), skipped }
}
function atomic(path: string, bytes: Buffer, exists: boolean) {
  directory(dirname(path), true)
  const temp = join(dirname(path), '.av-' + randomUUID())
  try {
    fs.writeFileSync(temp, bytes, { flag: 'wx', mode: 0o600, flush: true })
    if (exists) fs.renameSync(temp, path)
    else {
      fs.linkSync(temp, path)
    }
  } finally {
    if (stat(temp)) fs.unlinkSync(temp)
  }
}
export const versionPattern = /^\d{13}-(manual|before)-[a-f0-9]{64}\.json$/
export function archive(base: string, root: string, key: string) {
  const dir = join(base, hash(root))
  function mac(name: string, data: string) {
    return createHmac('sha256', key)
      .update(JSON.stringify([root, name, data]))
      .digest('hex')
  }
  function list() {
    if (!stat(base)) return []
    directory(base)
    if (!stat(dir)) return []
    directory(dir)
    return fs
      .readdirSync(dir)
      .filter((v) => versionPattern.test(v))
      .sort()
      .reverse()
  }
  function save(files: State, type = 'manual') {
    directory(base, true)
    directory(dir, true)
    for (const p of [base, dir])
      if (process.platform !== 'win32')
        ensure(
          (fs.statSync(p).mode & 0o077) === 0,
          '备份目录权限过宽，请设为 0700',
        )
    const name = Date.now() + '-' + type,
      data = JSON.stringify(validate(files)),
      v = name + '-' + mac(name, data) + '.json'
    atomic(join(dir, v), Buffer.from(data), false)
    return v
  }
  function load(v: string) {
    ensure(versionPattern.test(v))
    const data = read(join(dir, v), 12 * 1024 * 1024).toString()
    ensure(
      v.slice(-69, -5) === mac(v.slice(0, -70), data),
      '快照完整性校验失败',
    )
    return validate(JSON.parse(data))
  }
  return { list, save, load }
}
// The worker serializes requests. Re-scan before committing and compare each destination again.
// Reverse only our own writes, preserving concurrent edits if recovery itself encounters a conflict.
export function restore(
  root: string,
  base: string,
  key: string,
  current: State,
  target: State,
  paths: string[],
  fault?: () => void,
) {
  validate(target)
  validate(current)
  ensure(paths.length && new Set(paths).size === paths.length)
  const changes = paths.map((path) => {
    const next = target.find((e) => e.path === path),
      old = current.find((e) => e.path === path)
    ensure(next && next.data !== old?.data, '请选择有变化的文件')
    if (path === 'MEMORY.md' && old) {
      const incoming = new Set(
        content(next)!
          .split(/\r?\n/)
          .map((line) => line.trim()),
      )
      ensure(
        content(old)!
          .split(/\r?\n/)
          .every((line) => !line.trim() || incoming.has(line.trim())),
        '旧版会移除当前记忆，请在 Orca 中逐条处理遗忘或合并',
      )
    }
    return { next, old }
  })
  const merged = current
    .filter((e) => !paths.includes(e.path))
    .concat(changes.map((c) => c.next))
  validate(merged)
  ensure(
    merged.reduce((n, e) => n + Buffer.byteLength(e.data, 'base64'), 0) <=
      8 * 1024 * 1024,
    '恢复后超过容量限制',
  )
  const same = () =>
    ensure(
      JSON.stringify(scan(root).files) === JSON.stringify(current),
      '文件已变化，外部修改已保留。请重新预览。',
    )
  same()
  const backup = archive(base, root, key)
  const before = backup.save(current, 'before')
  backup.load(before)
  const done: typeof changes = []
  try {
    same()
    for (const c of changes) {
      const p = join(root, c.next.path)
      if (c.old)
        ensure(
          read(p, 512 * 1024).toString('base64') === c.old.data,
          '写入冲突',
        )
      atomic(p, Buffer.from(c.next.data, 'base64'), !!c.old)
      done.push(c)
      fault?.()
    }
  } catch {
    let safe = true
    for (const c of done.reverse()) {
      try {
        const p = join(root, c.next.path)
        ensure(read(p, 512 * 1024).toString('base64') === c.next.data)
        if (c.old) atomic(p, Buffer.from(c.old.data, 'base64'), true)
        else fs.unlinkSync(p)
      } catch {
        safe = false
      }
    }
    throw Error(
      (safe ? '写入失败，已回滚' : '回滚遇到冲突，停止使用 Bot，手动检查') +
        ' · ' +
        before,
    )
  }
  return before
}

export function overlaps(p: string, roots: string[]) {
  const canonical = (v: string) => (v + sep).normalize().toLowerCase()
  return roots.some(
    (r) =>
      canonical(r).startsWith(canonical(p)) ||
      canonical(p).startsWith(canonical(r)),
  )
}

// Only inspect immediate children and marker metadata. Never traverse a linked ancestor.
export function discover(home: string, roots: string[]) {
  const parent = join(home, '.orca', 'bots')
  const candidates: string[] = []
  let limited = false
  try {
    directory(home)
    if (!stat(dirname(parent))) return { candidates, limited }
    directory(dirname(parent))
    if (!stat(parent)) return { candidates, limited }
    directory(parent)
    const dir = fs.opendirSync(parent)
    try {
      for (let n = 0; ; n++) {
        const child = dir.readSync()
        if (!child) break
        if (n >= 512) {
          limited = true
          break
        }
        const path = join(parent, child.name)
        if (
          !child.isDirectory() ||
          dirname(path) !== parent ||
          path.length > 450 ||
          overlaps(path, [...roots, ...candidates])
        )
          continue
        try {
          directory(path)
          const markers = ['SOUL.md', 'MEMORY.md'].map((name) =>
            stat(join(path, name)),
          )
          if (
            markers.some(Boolean) &&
            markers.every((s) => !s || (s.isFile() && s.nlink === 1))
          )
            candidates.push(path)
        } catch {
          /* inaccessible or concurrently removed */
        }
      }
    } finally {
      dir.closeSync()
    }
  } catch {
    return { candidates: [], limited: true }
  }
  return { candidates: candidates.sort(), limited }
}
