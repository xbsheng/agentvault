import {
  atom,
  read,
  set,
  update,
  plugin,
  Stack,
  Row,
  Heading,
  Badge,
  Box,
  Button,
  Input,
  Select,
  Checkbox,
  Text,
  CodeView,
  Collapsible,
} from 'orca'
import type { Input as Request, Output, Action } from './protocol'
const removing = atom(false)
const home = atom<Output>({ message: '' }),
  note = atom<Output>({ message: '' }),
  busy = atom(false)
const bot = atom(''),
  draft = atom(''),
  picked = atom<string[]>([]),
  sharing = atom(false),
  repo = atom(''),
  device = atom('')
const list = atom<string[]>([]),
  mode = atom<Action>('home'),
  plan = atom<Output>({ message: '' }),
  selected = atom<string[]>([])
const review = atom(false),
  forget = atom(false),
  detail = atom<Output>({ message: '' }),
  index = atom(-1),
  page = atom(0),
  seen = atom<string[]>([]),
  offset = atom(0)
const version = atom(''),
  stale = atom(false),
  reopen = atom(''),
  candidates = atom<string[]>([])
let generation = 0
function clearReview() {
  set(selected, [])
  set(review, false)
  set(forget, false)
  set(index, -1)
  set(page, 0)
  set(seen, [])
  set(detail, { message: '' })
}
function invalidate() {
  const p = read(plan)
  if (!p.items) return
  if (read(mode) !== 'preview') {
    reset()
    return
  }
  set(reopen, p.items[read(index)]?.path || read(selected)[0] || '')
  clearReview()
  set(plan, { message: '' })
  set(stale, true)
}
function reset() {
  generation++
  set(busy, false)
  clearReview()
  set(stale, false)
  set(reopen, '')
  set(version, '')
  set(candidates, [])
  set(removing, false)
  set(plan, { message: '' })
  set(mode, 'home')
  set(list, [])
  set(device, '')
  set(note, { message: '' })
}
async function run(action: Action, extra: Partial<Request> = {}) {
  if (read(busy)) return
  if (
    (action === 'confirm' || action === 'detail') &&
    (!extra.token || extra.token !== read(plan).token)
  )
    return
  const id = ++generation
  set(busy, true)
  try {
    const answer = await plugin.request(
      'vault',
      {
        action,
        bot: read(bot),
        repo: read(repo),
        device: read(device),
        token: read(plan).token || '',
        ...extra,
      },
      { timeoutMs: 60000 },
    )
    if (id !== generation) return
    if (answer.invalid) invalidate()
    set(note, answer)
    if (answer.error) return
    if (action === 'discover') {
      set(candidates, [])
      set(home, { ...read(home), ...answer })
      return
    }
    if (
      action === 'enroll' ||
      action === 'home' ||
      action === 'add' ||
      action === 'remove'
    ) {
      reset()
      set(note, answer)
      set(picked, [])
      set(home, answer)
      set(bot, answer.roots?.at(-1) || '')
      set(draft, '')
    } else if (action === 'backup' && read(mode) === 'history') {
      set(mode, 'home')
      set(list, [])
    } else if (action === 'detail') {
      set(detail, answer)
      set(index, extra.index!)
      set(page, extra.page!)
      update(seen, (l) => [...new Set([...l, extra.index + '-' + extra.page])])
    } else if (answer.options) {
      set(mode, action)
      set(list, answer.options)
      set(offset, 0)
      if (action === 'packages') set(device, extra.device!)
    } else if (answer.items) {
      set(mode, action)
      clearReview()
      set(plan, answer)
      set(version, extra.version || '')
      set(stale, false)
      set(selected, action === 'preview' ? [] : answer.items.map((e) => e.path))
      if (action === 'preview' && read(reopen)) {
        const ix = answer.items.findIndex((e) => e.path === read(reopen))
        set(reopen, '')
        if (ix >= 0) {
          set(busy, false)
          await run('detail', { token: answer.token, index: ix, page: 0 })
        }
      }
    } else if (action === 'confirm') {
      reset()
      set(note, answer)
    }
  } catch {
    if (id !== generation) return
    if (action === 'confirm' || action === 'detail') invalidate()
    set(note, {
      error: true,
      message: '未能连接工作进程，请检查权限和操作结果后重试',
    })
  } finally {
    if (id === generation) set(busy, false)
  }
}
export function setup() {
  void run('home')
}
function time(v: string) {
  const d = new Date(Number(v.slice(0, 13)))
  const pad = (x: number) => String(x).padStart(2, '0')
  return (
    d.getFullYear() +
    '-' +
    pad(d.getMonth() + 1) +
    '-' +
    pad(d.getDate()) +
    ' ' +
    pad(d.getHours()) +
    ':' +
    pad(d.getMinutes()) +
    ':' +
    pad(d.getSeconds()) +
    (v.includes('-before-') ? ' · 恢复前' : ' · 手动')
  )
}
function wrap(s: string) {
  return s.replace(/([^ \n]{18})(?=[^ \n])/gu, '$1\u200b')
}
export default function Panel() {
  const h = read(home),
    n = read(note),
    roots = h.roots || [],
    active = read(bot),
    loading = read(busy),
    online = read(sharing)
  const m = read(mode),
    p = read(plan),
    items = p.items || [],
    choice = read(selected),
    local = m === 'preview',
    d = read(detail),
    i = read(index),
    j = read(page),
    pages = d.pages || 1
  const memories = choice.some((path) =>
      items.some((x) => x.path === path && x.memory),
    ),
    options = read(list),
    start = read(offset)
  const show = (ix: number, num = 0) =>
    run('detail', { token: p.token, index: ix, page: num })
  return (
    <Stack gap="md">
      <Row justify="between" wrap>
        <Heading>AgentVault</Heading>
        <Badge tone={online ? 'warning' : 'accent'}>
          {online ? '共享已开启' : '仅本机'}
        </Badge>
      </Row>
      {loading ? (
        <Text muted>正在处理…</Text>
      ) : n.message && n.message !== p.message ? (
        <Text tone={n.error ? 'danger' : 'success'}>{wrap(n.message)}</Text>
      ) : null}
      {read(stale) ? (
        <Box border="danger" padding="md" radius="md" gap="sm">
          <Heading level={2}>旧预览已失效</Heading>
          <Text>{time(read(version))}</Text>
          <Text>已清空选择和确认。请核对最新文件，再选择要恢复的内容。</Text>
          <Button
            icon="refresh"
            tone="accent"
            disabled={loading}
            onPress={() => run('preview', { version: read(version) })}
          >
            重新预览
          </Button>
          <Button variant="ghost" disabled={loading} onPress={reset}>
            取消
          </Button>
        </Box>
      ) : p.items ? (
        <Stack gap="sm">
          <Heading level={2}>
            {local ? '恢复预览' : m === 'publish' ? '上传审核' : '导入审核'}
          </Heading>
          <Text muted>{wrap(active)}</Text>
          {local ? (
            <Stack gap="xs">
              <Text size="md" weight="semibold">
                {time(read(version))}
              </Text>
              <Collapsible title="精确版本 ID">
                <CodeView code={read(version)} wrap />
              </Collapsible>
            </Stack>
          ) : null}
          <Text>{p.message}</Text>
          {local ? (
            <Button
              variant="outline"
              disabled={loading}
              onPress={() => {
                set(
                  selected,
                  items
                    .filter((x) => !x.memory && x.kind !== '相同')
                    .map((x) => x.path),
                )
                set(forget, false)
                set(review, false)
              }}
            >
              全选变更（记忆除外）
            </Button>
          ) : (
            <Text tone="warning">
              逐个打开并读完所有页。技能可能包含恶意指令，勿上传秘密或个人记忆。
            </Text>
          )}
          <Box maxHeight={320} scroll="y" gap="sm">
            {items.map((e, k) => (
              <Box key={e.path} gap="xs" border radius="md" padding="sm">
                {local ? (
                  <Checkbox
                    label={e.kind + ' · ' + wrap(e.path)}
                    checked={choice.includes(e.path)}
                    disabled={loading || e.kind === '相同'}
                    onChange={(yes) => {
                      set(review, false)
                      set(forget, false)
                      set(
                        selected,
                        yes
                          ? [...choice, e.path]
                          : choice.filter((x) => x !== e.path),
                      )
                    }}
                  />
                ) : (
                  <Text>{wrap(e.path)}</Text>
                )}
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={loading}
                  onPress={() => show(k)}
                >
                  {e.memory ? '审阅记忆' : local ? '对比内容' : '查看全文'}
                  {read(seen).includes(k + '-0') ? ' · 已打开' : ''}
                </Button>
              </Box>
            ))}
          </Box>
          {i >= 0 ? (
            <Stack gap="xs">
              <Text weight="semibold">{wrap(items[i].path)}</Text>
              {d.lines ? (
                <Stack gap="xs">
                  <Row wrap>
                    <Text tone="danger" weight="semibold">
                      − 本机
                    </Text>
                    <Text tone="success" weight="semibold">
                      + 将写入
                    </Text>
                    <Text muted>↵ 换行</Text>
                  </Row>
                  <Box maxHeight={280} scroll="y" gap="xs">
                    {d.lines.map((line, k) => {
                      const tone =
                        line.sign === '-'
                          ? 'danger'
                          : line.sign === '+'
                            ? 'success'
                            : 'neutral'
                      return (
                        <Box
                          key={String(k)}
                          background={tone === 'neutral' ? 'muted' : tone}
                          radius="sm"
                          padding="xs"
                        >
                          <Text size="md" tone={tone}>
                            {line.sign +
                              ' ' +
                              wrap(
                                line.text
                                  .replace(/ /g, '\u00a0')
                                  .replace(/\t/g, '⇥  '),
                              )}
                          </Text>
                        </Box>
                      )
                    })}
                  </Box>
                </Stack>
              ) : (
                <Stack gap="xs">
                  {local ? (
                    <Text muted>大文本 · 按页查看本机与将写入全文</Text>
                  ) : null}
                  <CodeView code={d.text || ''} wrap maxHeight="md" />
                </Stack>
              )}
              {pages > 1 ? (
                <Row justify="between" wrap>
                  <Button
                    disabled={loading || !j}
                    onPress={() => show(i, j - 1)}
                  >
                    上页
                  </Button>
                  <Text>
                    {j + 1} / {pages}
                  </Text>
                  <Button
                    disabled={loading || j + 1 >= pages}
                    onPress={() => show(i, j + 1)}
                  >
                    下页
                  </Button>
                </Row>
              ) : null}
            </Stack>
          ) : null}
          {memories ? (
            <Checkbox
              label="已核对 Orca 遗忘要求，所选记忆无已遗忘信息"
              disabled={loading}
              checked={read(forget)}
              onChange={(v) => set(forget, v)}
            />
          ) : null}
          <Checkbox
            label={
              m === 'publish'
                ? '已审核全部内容，无凭证或记忆，允许写入私有仓库'
                : '已暂停 Bot，确认内容安全，写入前自动备份'
            }
            disabled={loading || !choice.length}
            checked={read(review)}
            onChange={(v) => set(review, v)}
          />
          <Row wrap>
            <Button
              disabled={
                loading ||
                !choice.length ||
                !read(review) ||
                (memories && !read(forget))
              }
              onPress={() =>
                run('confirm', {
                  token: p.token,
                  paths: choice,
                  review: read(review),
                  forget: read(forget),
                })
              }
            >
              {m === 'publish' ? '确认上传' : local ? '确认恢复' : '确认导入'} ·{' '}
              {choice.length}
            </Button>
            <Button disabled={loading} variant="ghost" onPress={reset}>
              取消
            </Button>
          </Row>
        </Stack>
      ) : (
        <Stack gap="md">
          <Box border radius="md" padding="md" gap="sm">
            <Heading level={2}>本机 Bot · {roots.length}</Heading>
            <Text muted>设备 {h.device || '读取中'}</Text>
            {!roots.length ? (
              <Text muted>
                先选择下方候选，或手动登记目录。登记后点击快照才会备份。
              </Text>
            ) : null}
            {roots.map((r) => (
              <Checkbox
                key={r}
                label={wrap(r)}
                checked={read(picked).includes(r)}
                disabled={loading}
                onChange={(v) =>
                  update(picked, (l) =>
                    v ? [...l, r] : l.filter((x) => x !== r),
                  )
                }
              />
            ))}
            {roots.length ? (
              <Row wrap>
                <Button
                  icon="database"
                  disabled={loading}
                  onPress={() => run('backup', { roots })}
                >
                  全部快照
                </Button>
                <Button
                  variant="outline"
                  disabled={loading || !read(picked).length}
                  onPress={() => run('backup', { roots: read(picked) })}
                >
                  备份所选 · {read(picked).length}
                </Button>
              </Row>
            ) : null}
          </Box>
          <Box gap="sm" padding="sm" border radius="md">
            <Row wrap justify="between">
              <Heading level={2}>发现 Bot</Heading>
              <Button
                icon="refresh"
                size="sm"
                variant="ghost"
                disabled={loading}
                onPress={() => run('discover')}
              >
                刷新候选
              </Button>
            </Row>
            <Text muted>仅检查 ~/.orca/bots 下一级目录及标记文件属性</Text>
            {h.limited ? (
              <Text tone="warning">目录不可用或检查已达上限，可手动登记。</Text>
            ) : null}
            {h.candidates?.length ? (
              <Stack gap="sm">
                <Box maxHeight={180} scroll="y" gap="sm">
                  {h.candidates.map((r) => (
                    <Checkbox
                      key={r}
                      label={wrap(r)}
                      disabled={loading}
                      checked={read(candidates).includes(r)}
                      onChange={(yes) =>
                        update(candidates, (l) =>
                          yes ? [...l, r] : l.filter((x) => x !== r),
                        )
                      }
                    />
                  ))}
                </Box>
                <Button
                  disabled={loading || !read(candidates).length}
                  onPress={() =>
                    run('enroll', { roots: read(candidates), review: true })
                  }
                >
                  确认登记所选 · {read(candidates).length}
                </Button>
              </Stack>
            ) : (
              <Text muted>暂无新候选</Text>
            )}
            <Input
              label="Bot 根目录"
              placeholder="含 SOUL.md 或 MEMORY.md"
              maxLength={450}
              value={read(draft)}
              disabled={loading}
              onChange={(v) => set(draft, v)}
            />
            <Button
              icon="add"
              variant="outline"
              disabled={loading || !read(draft)}
              onPress={() => {
                reset()
                return run('add', { bot: read(draft) })
              }}
            >
              登记目录
            </Button>
          </Box>
          {roots.length ? (
            <Stack gap="sm">
              <Heading level={2}>版本与共享</Heading>
              <Select
                label="版本与共享的目标 Bot"
                value={active}
                disabled={loading}
                options={roots.map((r) => ({
                  value: r,
                  label: r.length > 24 ? '…' + r.slice(-22) : r,
                }))}
                onChange={(v) => {
                  reset()
                  set(bot, v)
                }}
              />
              {active.length > 24 ? <Text muted>{wrap(active)}</Text> : null}
              {read(removing) ? (
                <Row wrap>
                  <Button
                    tone="danger"
                    disabled={loading}
                    onPress={() => run('remove', { review: true })}
                  >
                    确认取消登记（保留数据）
                  </Button>
                  <Button variant="ghost" onPress={reset}>
                    返回
                  </Button>
                </Row>
              ) : (
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={loading}
                  onPress={() => {
                    reset()
                    set(removing, true)
                  }}
                >
                  取消此目录登记
                </Button>
              )}
              <Button
                icon="refresh"
                disabled={loading}
                onPress={() => run('history')}
              >
                查看版本历史
              </Button>
              <Checkbox
                label="启用 GitHub 私有技能共享"
                checked={online}
                disabled={loading}
                onChange={(v) => {
                  reset()
                  set(sharing, v)
                }}
              />
              {online ? (
                <Stack gap="sm">
                  <Input
                    label="已有私有仓库"
                    placeholder="owner/repo"
                    disabled={loading}
                    value={read(repo)}
                    onChange={(v) => {
                      reset()
                      set(repo, v)
                    }}
                  />
                  <Row wrap>
                    <Button
                      disabled={loading || !read(repo)}
                      onPress={() => run('skills')}
                    >
                      选技能上传
                    </Button>
                    <Button
                      disabled={loading || !read(repo)}
                      variant="outline"
                      onPress={() => run('devices')}
                    >
                      浏览设备
                    </Button>
                  </Row>
                </Stack>
              ) : null}
              {['history', 'devices', 'packages', 'skills'].includes(m) ? (
                <Stack gap="xs">
                  <Text muted>
                    {m === 'packages'
                      ? '设备 ' + read(device)
                      : m === 'history'
                        ? '选择版本预览'
                        : m === 'skills'
                          ? '选择技能审核'
                          : '选择来源设备'}{' '}
                    · {options.length} 项
                  </Text>
                  {!options.length ? (
                    <Text>
                      {m === 'history'
                        ? '暂无版本，先为此 Bot 创建快照。'
                        : '暂无记录'}
                    </Text>
                  ) : null}
                  {options.slice(start, start + 12).map((v) => (
                    <Button
                      key={v}
                      tooltip={v}
                      variant="outline"
                      disabled={loading}
                      onPress={() =>
                        m === 'history'
                          ? run('preview', { version: v })
                          : m === 'skills'
                            ? run('publish', { skill: v })
                            : m === 'devices'
                              ? run('packages', { device: v })
                              : run('import', { version: v })
                      }
                    >
                      {m === 'history'
                        ? time(v)
                        : m === 'packages'
                          ? '预览 · ' + v.slice(0, 16)
                          : v}
                    </Button>
                  ))}
                  {options.length > 12 ? (
                    <Row>
                      <Button
                        disabled={!start}
                        onPress={() => set(offset, start - 12)}
                      >
                        上页
                      </Button>
                      <Button
                        disabled={start + 12 >= options.length}
                        onPress={() => set(offset, start + 12)}
                      >
                        下页
                      </Button>
                    </Row>
                  ) : null}
                </Stack>
              ) : null}
            </Stack>
          ) : null}
          <Text muted size="xs">
            本机明文快照 · 请使用加密磁盘
          </Text>
          <Text muted size="xs">
            {wrap(h.base || '~/.agentvault-v1')}
          </Text>
        </Stack>
      )}
    </Stack>
  )
}
