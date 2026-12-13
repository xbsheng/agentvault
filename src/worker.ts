import type { OrcaWorkerApi } from 'orca/worker'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { randomBytes, randomUUID } from 'node:crypto'
import {
  archive,
  register,
  discover,
  overlaps,
  scan,
  restore,
  ensure,
  content,
  isMemory,
  isSkill,
  reviewSkill,
  ensureNewSkill,
  hash,
  type State,
  type Entry,
} from './core.ts'
import { compare } from './diff.ts'
import { github } from './github.ts'
import type { Input, Output } from './protocol'

type Config = { device: string; key: string; roots: string[] }
type Plan = {
  token: string
  at: number
  root: string
  current: State
  target: State
  mode: string
  repo: string
  id: string
  seen: Set<string>
}
function display(e?: Entry) {
  if (!e) return '（不存在）'
  return (
    content(e) ??
    '二进制 · ' +
      Buffer.from(e.data, 'base64').length +
      ' B · SHA-256 ' +
      hash(e.data)
  )
}
export default function activate(orca: OrcaWorkerApi) {
  const base = join(homedir(), '.agentvault-v1')
  let plan: Plan | undefined,
    busy = false
  async function handle(q: Input): Promise<Output> {
    const config = (await orca.storage.get('local-v1')) as Config | undefined
    const {
      action: a,
      bot: root = '',
      repo = '',
      device = '',
      version = '',
    } = q
    const cfg = config ?? {
      device: randomBytes(8).toString('hex'),
      key: randomBytes(32).toString('hex'),
      roots: [],
    }
    const { roots, key } = cfg
    if (a === 'discover') return { message: '', ...discover(homedir(), roots) }
    if (a === 'add' || a === 'enroll') {
      const selected = a === 'add' ? [root] : q.roots
      ensure(
        Array.isArray(selected) &&
          selected.length &&
          roots.length + selected.length <= 40,
        '请选择目录，最多登记 40 个',
      )
      if (a === 'enroll') {
        const { candidates } = discover(homedir(), roots)
        ensure(
          q.review === true && selected.every((r) => candidates.includes(r)),
          '请刷新候选并确认所选目录',
        )
      }
      const next = roots.slice()
      for (const r of selected) {
        ensure(!overlaps(r, next), '目录重复或嵌套')
        next.push(register(r, base))
      }
      await orca.storage.set('local-v1', { ...cfg, roots: next })
      return {
        message: '已登记 ' + selected.length + ' 个目录，尚未备份',
        roots: next,
        base,
        device: cfg.device,
        ...discover(homedir(), next),
      }
    }
    if (a === 'remove') {
      ensure(roots.includes(root) && q.review, '请确认移除登记')
      roots.splice(roots.indexOf(root), 1)
      plan = undefined
      await orca.storage.set('local-v1', cfg)
      return {
        ...discover(homedir(), roots),
        message: '已取消登记，快照和原文件仍保留',
        roots,
        base,
        device: cfg.device,
      }
    }
    if (a === 'home')
      return {
        message: '',
        ...discover(homedir(), roots),
        roots,
        base,
        device: config ? cfg.device : '首次登记后生成',
      }
    ensure(config, '请先登记 Bot')
    if (a === 'backup') {
      const chosen = q.roots ?? []
      ensure(chosen.length && chosen.every((p) => roots.includes(p)))
      let count = 0,
        skipped = 0,
        done = 0
      for (const p of new Set(chosen)) {
        try {
          const result = scan(p)
          ensure(result.files.length, '没有可备份文件')
          archive(base, p, key).save(result.files)
          count += result.files.length
          skipped += result.skipped
          done++
        } catch (e) {
          throw Error(
            '已完成 ' + done + ' 个，停止于 ' + p + ' · ' + message(e),
          )
        }
      }
      return {
        message:
          '已备份 ' +
          done +
          ' 个 Bot · ' +
          count +
          ' 文件 · 过滤 ' +
          skipped +
          ' 项',
      }
    }
    ensure(roots.includes(root), '请选择已登记的 Bot')
    const vault = archive(base, root, key)
    if (a === 'history')
      return {
        message: '本机最近 1000 个版本 · 新到旧',
        options: vault.list().slice(0, 1000),
      }
    if (a === 'devices' || a === 'packages')
      return {
        message: '私有仓库 · ' + repo,
        options: github(repo).list(a === 'devices' ? '' : device),
      }
    if (a === 'confirm' || a === 'detail') {
      const p = plan
      ensure(
        p &&
          q.token === p.token &&
          root === p.root &&
          Date.now() - p.at < 600000,
        '预览已失效，请重新预览',
      )
      if (a === 'detail') {
        const i = q.index ?? -1,
          page = q.page ?? 0,
          e = p.target[i]
        ensure(e && Number.isInteger(i) && Number.isInteger(page) && page >= 0)
        const old = p.current.find((x) => x.path === e.path)
        const left = old ? display(old) : undefined,
          right = display(e)
        const lines = p.mode === 'preview' ? compare(left, right) : undefined
        const full =
          p.mode === 'publish'
            ? '待上传\n' + right
            : '− 本机\n' +
              (left ?? '（不存在）') +
              '\n────────\n+ 将写入\n' +
              right
        // Do not split an emoji between review pages.
        const boundary = (n: number) =>
          n - Number(/[\uDC00-\uDFFF]/.test(full.charAt(n)))
        const pages = lines
          ? Math.ceil(lines.length / 40)
          : Math.ceil(full.length / 3500)
        ensure(page < pages)
        p.seen.add(i + '-' + page)
        if (
          Array.from({ length: pages }, (_, j) =>
            p.seen.has(i + '-' + j),
          ).every(Boolean)
        )
          p.seen.add(e.path)
        return {
          message: '',
          ...(lines
            ? { lines: lines.slice(page * 40, page * 40 + 40) }
            : {
                text: full.slice(
                  boundary(page * 3500),
                  boundary((page + 1) * 3500),
                ),
              }),
          pages,
        }
      }
      const paths = q.paths ?? []
      ensure(q.review === true && paths.length, '请勾选文件并确认审核')
      if (p.mode !== 'preview')
        ensure(
          paths.length === p.target.length &&
            p.target.every((e) => paths.includes(e.path) && p.seen.has(e.path)),
          '共享前须逐页审阅整个技能',
        )
      if (p.mode === 'publish') {
        plan = undefined
        ensure(
          JSON.stringify(scan(root).files) === JSON.stringify(p.current),
          '本机内容已变化，请重新预览',
        )
        const name = github(p.repo).upload(cfg.device, p.target, p.id)
        return {
          message: '已上传至 ' + p.repo + ' · ' + cfg.device + '/' + name,
        }
      }
      if (paths.some(isMemory))
        ensure(
          q.forget === true &&
            paths.every((path) => !isMemory(path) || p.seen.has(path)),
          '请逐页审阅记忆，确认没有已遗忘内容',
        )
      for (const path of paths.filter(isSkill)) {
        const marker = path.split('/').slice(0, 2).join('/') + '/SKILL.md'
        ensure(
          paths.includes(marker) || p.current.some((e) => e.path === marker),
          '请同时恢复技能的 SKILL.md',
        )
      }
      plan = undefined
      if (p.mode === 'import') ensureNewSkill(root, p.target)
      restore(root, base, key, p.current, p.target, paths)
      return {
        message: '已写入 ' + paths.length + ' 个文件 · 已创建恢复前版本',
      }
    }
    if (a === 'preview' || a === 'publish' || a === 'import') plan = undefined
    const current = scan(root).files
    if (a === 'skills')
      return {
        message: '选择一个自定义文本技能',
        options: current
          .filter((e) => /^skills\/[^/]+\/SKILL\.md$/.test(e.path))
          .map((e) => e.path.split('/')[1]),
      }
    let target: State,
      id = ''
    if (a === 'preview') target = vault.load(version)
    else if (a === 'publish') {
      target = reviewSkill(current, q.skill || '')
      id = github(repo).id
    } else {
      ensure(a === 'import')
      target = github(repo).download(device, version)
      ensureNewSkill(root, target)
    }
    const items = target.map((e) => {
      const old = current.find((x) => x.path === e.path)
      return {
        path: e.path,
        kind:
          a === 'publish'
            ? '上传'
            : !old
              ? '新增'
              : old.data === e.data
                ? '相同'
                : '覆盖',
        memory: isMemory(e.path),
      }
    })
    plan = {
      target,
      current,
      root,
      repo,
      id,
      mode: a,
      at: Date.now(),
      token: randomUUID(),
      seen: new Set(),
    }
    return {
      items,
      token: plan.token,
      message:
        a === 'preview'
          ? '本机独有 ' +
            current.filter((e) => !target.some((x) => x.path === e.path))
              .length +
            ' 项，全部保留'
          : (a === 'publish' ? '上传至 ' : '从以下仓库导入 ') + repo,
    }
  }
  orca.panels.handle('vault', async (q) => {
    if (busy) return { error: true, message: '正在执行，请稍后重试' }
    busy = true
    try {
      return await handle(q)
    } catch (e) {
      const invalid =
        (q.action === 'confirm' || q.action === 'detail') &&
        (!plan ||
          plan.token !== q.token ||
          plan.root !== q.bot ||
          Date.now() - plan.at >= 600000)
      if (invalid && plan?.token === q.token) plan = undefined
      return { error: true, invalid, message: message(e) }
    } finally {
      busy = false
    }
  })
}
function message(e: unknown) {
  return e instanceof Error && !(e instanceof SyntaxError)
    ? e.message.slice(0, 500)
    : '数据格式错误'
}
