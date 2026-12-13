const fs = require('node:fs'),
  path = require('node:path'),
  { execFileSync } = require('node:child_process')
const [api, flag, host, url, method, verb] = process.argv.slice(2)
if (
  api !== 'api' ||
  flag !== '--hostname' ||
  host !== 'github.com' ||
  !url.startsWith('repos/demo/vault')
)
  process.exit(3)
const out = (x) => console.log(JSON.stringify(x))
if (url === 'repos/demo/vault')
  out({
    private: !process.env.PUBLIC,
    visibility: 'private',
    id: 123,
    full_name: 'demo/vault',
  })
else {
  const rel = url.split('/contents/')[1],
    root = process.env.REPO,
    p = path.join(root, rel)
  if (!p.startsWith(root + '/agentvault-v1/')) process.exit(4)
  if (method === '--method' && verb === 'PUT') {
    const data = JSON.parse(fs.readFileSync(0, 'utf8'))
    fs.mkdirSync(path.dirname(p), { recursive: true })
    fs.writeFileSync(p, Buffer.from(data.content, 'base64'), { flag: 'wx' })
    const git = (...args) => execFileSync('/usr/bin/git', args, { cwd: root })
    git('add', '--', rel)
    git(
      '-c',
      'user.name=demo',
      '-c',
      'user.email=test@example.invalid',
      'commit',
      '-m',
      data.message,
    )
    out({})
  } else if (fs.statSync(p).isDirectory())
    out(
      fs
        .readdirSync(p, { withFileTypes: true })
        .map((d) => ({ type: d.isDirectory() ? 'dir' : 'file', name: d.name })),
    )
  else
    out({
      type: 'file',
      encoding: 'base64',
      path: rel,
      content: fs.readFileSync(p).toString('base64'),
    })
}
