import { dirname } from 'node:path'
import { execFileSync } from 'node:child_process'
import { ensure, hash, validate, type State } from './core.ts'
const device = /^[0-9a-f]{16}$/
const file = /^[a-f0-9]{64}\.json$/
export function github(repo: string) {
  ensure(
    /^[a-z\d][a-z\d-]{0,38}\/[a-z\d_][a-z\d._-]{0,99}$/i.test(repo),
    '仓库格式应为 owner/repo',
  )
  const base = 'repos/' + repo
  function request(url: string, input?: object) {
    let result
    try {
      result = execFileSync(
        'gh',
        [
          'api',
          '--hostname',
          'github.com',
          url,
          ...(input ? ['--method', 'PUT', '--input', '-'] : []),
        ],
        {
          cwd: dirname(process.execPath),
          env: {
            ...process.env,
            GH_PROMPT_DISABLED: '1',
            GH_DEBUG: '',
            GH_HOST: 'github.com',
            GH_PAGER: 'cat',
          },
          input: input ? JSON.stringify(input) : undefined,
          encoding: 'utf8',
          timeout: 12000,
          maxBuffer: 2e6,
          stdio: ['pipe', 'pipe', 'pipe'],
        },
      )
    } catch {
      throw Error(
        'gh 请求失败，请检查登录、仓库权限、版本路径与网络；首次上传需已初始化的仓库',
      )
    }
    return JSON.parse(result)
  }
  function check() {
    const r = request(base)
    ensure(
      Number.isSafeInteger(r.id) &&
        r.private === true &&
        r.visibility === 'private' &&
        r.full_name?.toLowerCase() === repo.toLowerCase() &&
        !r.fork,
      '仅允许指定的非分叉私有仓库',
    )
    return String(r.id)
  }
  const id = check()
  const folder = base + '/contents/agentvault-v1/'
  function list(d = '') {
    ensure(!d || device.test(d))
    const items = request(folder + d)
    ensure(Array.isArray(items) && items.length < 1000, '目录过大或格式错误')
    return items
      .filter(
        (x) =>
          x.type === (d ? 'file' : 'dir') && (d ? file : device).test(x.name),
      )
      .map((x) => String(x.name))
      .sort()
  }
  function upload(d: string, entries: State, expected: string) {
    ensure(device.test(d) && expected === id, '仓库已更换')
    const body = JSON.stringify(validate(entries, true))
    const name = hash(body) + '.json'
    request(folder + d + '/' + name, {
      message: 'AgentVault · reviewed skill',
      content: Buffer.from(body).toString('base64'),
    })
    return name
  }
  function download(d: string, name: string) {
    ensure(device.test(d) && file.test(name))
    const obj = request(folder + d + '/' + name)
    ensure(
      obj.type === 'file' &&
        obj.encoding === 'base64' &&
        !obj.target &&
        obj.path === 'agentvault-v1/' + d + '/' + name,
    )
    const body = Buffer.from(obj.content, 'base64').toString()
    ensure(hash(body) + '.json' === name, '共享包摘要不匹配')
    const entries = validate(JSON.parse(body), true)
    ensure(JSON.stringify(entries) === body)
    return entries
  }
  return { list, upload, download, id }
}
