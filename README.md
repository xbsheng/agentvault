# AgentVault 0.1.1

在运行 Orca 的主机上，为明确登记的 Bot 创建本地快照。可按文件比较、恢复，也可把逐项审核过的自定义文本技能交给另一台设备。默认离线，没有定时任务、联网扫描或自动同步。各设备分别安装和登记，同一账号的两台电脑也有不同设备编号。


**升级前请先读[版本变化与迁移说明](更新与升级-0.1.1.md)**。旧版 `local.agentvault` 的登记和校验密钥不会自动转入 `xbsheng.agentvault`。保留原配置、插件存储及快照，勿同时运行两个版本。快照是明文，恢复前请暂停 Bot。

## 安装与权限

需要 Orca ≥ 1.4.246，无需构建。待 [Orca 社区目录](https://orca.dev/plugins/xbsheng/agentvault) 收录后可在市场安装，或直接安装 Git 标签。

```sh
orca plugin install xbsheng/agentvault@v0.1.1 --json
```

离线安装请从 [Release](https://github.com/xbsheng/agentvault/releases/tag/v0.1.1) 下载 AgentVault ZIP 和同名 .sha256 文件，在空目录中执行以下命令。若从源码检出，请直接进入仓库根目录，从 validate 开始。

```sh
sha256sum -c AgentVault-0.1.1.zip.sha256
unzip AgentVault-0.1.1.zip
cd agentvault
orca plugin validate . --json
orca plugin inspect . --json
orca plugin install . --json
```

请核对发布者 xbsheng、版本 0.1.1、一个 AgentVault 侧栏和 `storage:own`。安装时以 Orca 显示的实际身份为准。trusted-worker 在主机上用当前系统账号运行 Node，具有该账号的文件和进程权限。storage:own 限定 Orca 存储接口，无法限制 Node 权限。授权前应检查 src/worker.ts、core.ts 和 github.ts。不要在不可信的系统、PATH 或共享账号上启用。

若收到 `approval_required`，核对来源、权限和内容，仅在本人信任时按本次返回的指纹命令授权。开启插件后打开 AgentVault 侧栏。

## 三分钟离线试用

只创建临时示例。以下适用于 Linux 和 macOS，始终使用输出的真实绝对路径。

```sh
demo="$(mktemp -d)"
demo="$(cd "$demo" && pwd -P)"
mkdir -p "$demo/舟/memory" "$demo/舟/skills/hello" "$demo/岸"
printf '你是示例助手。\n' > "$demo/舟/SOUL.md"
printf '模拟事实。\n' > "$demo/舟/MEMORY.md"
printf '一篇示例。\n' > "$demo/舟/memory/day.md"
printf '# Hello\n展示问候。\n' > "$demo/舟/skills/hello/SKILL.md"
printf '另一位助手。\n' > "$demo/岸/SOUL.md"
printf '%s\n' "$demo/舟" "$demo/岸"
```

分别登记这两个路径，保持「仅本机」。点「全部快照」，或勾选一个目录再点「备份所选」。然后在同一个终端改变示例角色。

```sh
printf '临时改动。\n' > "$demo/舟/SOUL.md"
```

选择「舟」为目标，打开版本历史，选手动版本，点「对比内容」核对 SOUL.md。勾选该项和确认框，再点「确认恢复」。验证文件回到“你是示例助手。”，历史新增「恢复前」版本。试用后可取消目录登记，这不会删除原件或快照。

## 日常备份与恢复

- 只登记本人确认的本机 Bot 根目录，须已有常规 SOUL.md 或 MEMORY.md。使用规范绝对路径，不含链接、末尾分隔符或重叠目录。最多 40 个。无法检测伪装成本地盘的网络挂载，请勿选择云盘、网络卷或项目目录。没有读取 Orca Bot 注册表，备份列表来自本人登记。
- 在 Bot 空闲时操作，暂停写入、同步和并发面板。全机备份指全部已登记目录。按目录顺序独立保存，遇错停止且已完成的快照保留。版本历史显示最近 1000 个版本。
- 历史 → 目标版本 → 对比内容。文件显示新增、覆盖或相同，文本按页展示行差异或全文，图片比较大小和摘要。本机独有文件保留。可逐项选择，或全选非记忆变更后再补选需要的记忆。新技能请带上 SKILL.md。预览有效期 10 分钟，进程重启或另一次预览会令旧确认失效。
- **遗忘优先**。所有记忆默认不选，需要逐页审阅和单独确认。若旧 MEMORY.md 会删除当前任意非空行，写入会被阻止。请在 Orca 内由所有者逐条处理替换或遗忘，勿用文件覆盖规避 Orca 规则。插件不读取遗忘历史、不会调用遗忘命令，无法判断一个已删除的事实是否曾被要求遗忘。无法确认时不要恢复。历史快照仍可能含已遗忘内容，按下节清理。
- 写入前重新比对文件集，创建并读回校验「恢复前」版本。每个文件同目录临时写入，新增不覆盖，替换前检查原文。失败时逆序回滚，已被其他进程改动的文件留给本人处理。恢复后检查内容再启动 Bot。若需撤回，选「恢复前」版本重新预览和确认。新增文件不会因旧版缺失而自动删除，请人工核对。中断或回滚冲突时暂停 Bot，保留现场和快照，按报错中的版本核对文件，记忆仍遵守遗忘规则。
- 多文件写入没有跨进程事务或断电保证。中断可能留下部分文件、空目录或 .av- 临时文件。不能防御有本机写权限的恶意进程在检查与写入间替换路径。只在受信任的本地文件系统操作，文件系统需支持硬链接和原子重命名。恢复的文件使用私有权限，不恢复原执行位、ACL 和时间戳。

## 备份范围与隐私

| 范围 | 规则 |
| --- | --- |
| 角色与记忆 | 仅 SOUL.md、MEMORY.md、memory/ 下的 .md |
| 自定义技能 | 仅 skills/名称/ 下带 SKILL.md 的普通目录。支持 md、txt、csv、json、yaml、yml、toml、py、js、ts、mjs、sh、css、html、xml、svg、png、jpg、jpeg、webp、gif |
| 排除 | 隐藏路径、AGENTS.md、CLAUDE.md、bot.json、凭证和常见运行时、依赖、构建产物目录等。完整规则见 src/core.ts。拒绝链接、非法路径、可疑秘密和不安全文本，部分不支持项直接过滤 |
| 限制 | 规范 UTF-8 文本或所列图片。单文件 ≤ 512 KiB，每个 Bot ≤ 300 文件、8 MiB，路径最多 10 段、240 字符。文件名使用文字、数字、空格、点、下划线和短横线，首尾有限制 |

快照在 Orca 主机的 ~/.agentvault-v1/目录路径的SHA256/ 下，每个 JSON 文件名含毫秒时间、manual 或 before 和 HMAC-SHA256。目录位置在侧栏显示。新建目录 0700、文件 0600，Windows 需另查用户 ACL。**内容采用 Base64 明文存储，没有应用层加密**。请使用加密磁盘，限制系统账号与备份工具访问，不要同步到公共位置。设备号、登记路径和随机校验密钥在 Orca 的插件私有存储 local-v1 中。HMAC 只校验来源与完整性，不能抵御同账号恶意程序。仅复制 JSON 到另一台电脑、改名、移动 Bot 目录或丢失插件存储后无法直接恢复。清理或卸载前请确认所需数据仍可访问。

没有自动过期或安全擦除。需要清理遗忘信息时，在停止插件后按目录和时间人工核对并移除涉及的所有快照及系统备份副本。取消登记不会清除这些文件。秘密检测是启发式的，无法识别任意格式、改写或藏在资源中的私密内容。请勿在 Bot 资料中放置秘密。

## 可选的 GitHub 私有共享

仅在本人有权访问且信任成员的 github.com 非分叉私有仓库使用。先准备已有默认分支的专用仓库和已登录的官方 gh。插件复用系统 gh api，使用主机已有的认证，不接收或保存令牌，不执行 git clone、仓库脚本或创建仓库。登录、仓库创建和权限管理均由本人负责。

1. 来源设备选择 Bot，开启共享，填 owner/repo。点「选技能上传」，选择一个本人编写的技能。插件按路径提取通过白名单的文件，检查仓库身份与私有性。核对列表是否完整，逐项查看全部页，确认无个人记忆、凭证、恶意指令或未经授权的内容，再确认上传。确认时复核本机状态、仓库编号与可见性。
2. 仅提交所选技能的合规文本，最多 40 文件，编码后的 JSON ≤ 64000 字节。拒绝图片、记忆路径、可疑凭证和识别出的本机角色或记忆原文。不能可靠识别片段、混淆或其他 Bot 的资料，必须人工审核。被过滤的依赖不会上传。未提供原始快照、记忆或角色的上传入口。
3. 通过 Contents API 新建 agentvault-v1/设备号/内容SHA256.json。相同包不覆盖，重复上传、分支保护或首次浏览空目录可能返回 gh 错误。每层目录需少于 1000 项。超时先检查仓库实际结果。私有仓库对成员和 GitHub 仍可见，提交历史可能长期保留。没有端到端加密，仓库可见性也可能被管理员更改。
4. 接收设备选择目标 Bot，开启共享，填同一仓库，点「浏览设备」，选来源编号与版本摘要。检查摘要和每个文件，暂停 Bot 后确认导入。摘要校验不能证明作者身份。拒绝同名目录，写入前同样创建快照。插件不执行导入内容，导入后文件位于 skills/，Orca 或 Bot 后续可能发现和使用它。只导入可信技能。不需要时关闭共享，面板新会话默认关闭。

## 验证和开发

安装包内为可直接加载的 TS/TSX 源文件。开发时在副本上运行下列命令，类型检查需要 TypeScript 5.9 与 @types/node 22，并由完整 Orca CLI 生成 .orca/types。测试使用模拟宿主。请使用独立临时 HOME 和 Orca 配置，避免发现真实 Bot。

```sh
orca plugin types . --json
npx tsc -p .
orca plugin validate . --json
orca plugin inspect . --json
orca plugin test . --json
orca plugin check . --json
```

## 打包与回归

在 Linux 干净副本中使用 Python 3、Node.js 24、Git 和 unzip。打包会覆盖当前目录的同名 ZIP 和摘要。集成测试使用临时 HOME、模拟 gh 和本地 Git 仓库。

```sh
node --test tests/e2e.mjs
python3 tests/package.py
sha256sum -c AgentVault-0.1.1.zip.sha256
```

若有原版 AgentVault-0.1.0.zip，可将其放在根目录后执行 `node --test tests/upgrade.mjs`。这只测试共享同一模拟存储时的格式兼容性，不能证明跨身份迁移。

额外面板测试只在临时副本中运行。将 tests 下两个 `*.fixture.tsx` 复制到副本的 src 下并改后缀为 `.test.tsx`，在副本的 src/panel.tsx 末尾另起一行添加 `export { reset as resetForTest }`。使用 /tmp 下新建的空 HOME，在其中创建空文件 `.av-disposable`，再用隔离配置执行 `orca plugin test . --json`。可选的 tests/scenes.py 接受名为 lab 的新临时目录路径，生成界面模拟副本。

## 许可证

[MIT](LICENSE) · Copyright (c) 2026 xbsheng
