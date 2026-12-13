// Bound both the dynamic programming table and the number of panel nodes.
// Keep line endings in the comparison so a trailing newline is a real change.
export function compare(left: string | undefined, right: string) {
  if ((left?.length ?? 0) + right.length > 12000) return
  const split = (s: string) =>
    s.match(/[^\r\n]*(?:\r\n|\r|\n)|[^\r\n]+$/g) ?? []
  const a = split(left ?? ''),
    b = split(right)
  if (a.length + b.length > 160) return
  const lengths = Array.from(
    { length: a.length + 1 },
    () => new Uint16Array(b.length + 1),
  )
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      lengths[i][j] =
        a[i] === b[j]
          ? 1 + lengths[i + 1][j + 1]
          : Math.max(lengths[i + 1][j], lengths[i][j + 1])
  const lines: { sign: string; text: string }[] = []
  function push(sign: string, s: string) {
    const ending = s.endsWith('\r\n')
      ? ' ␍↵'
      : s.endsWith('\r')
        ? ' ␍'
        : s.endsWith('\n')
          ? ' ↵'
          : ''
    lines.push({ sign, text: s.replace(/[\r\n]+$/, '') + ending })
  }
  let i = 0,
    j = 0
  while (i < a.length || j < b.length) {
    if (a[i] === b[j]) {
      push(' ', a[i++])
      j++
    } else if (
      j === b.length ||
      (i < a.length && lengths[i + 1][j] >= lengths[i][j + 1])
    )
      push('-', a[i++])
    else push('+', b[j++])
  }
  if (!b.length) push('+', '（空文件）')
  if (!a.length)
    lines.unshift({
      sign: '-',
      text: left === undefined ? '（不存在）' : '（空文件）',
    })
  return lines
}
