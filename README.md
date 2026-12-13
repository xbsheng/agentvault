# AgentVault 0.1.1

Orca 侧栏插件，用于本机 Bot 快照、逐文件比较与恢复。默认离线，可选择通过 GitHub 私有仓库共享审阅过的自定义文本技能。

[安装、离线示例、恢复与隐私说明](agentvault/README.md) · [从 0.1.0 升级](更新与升级-0.1.1.md)

## 从源码安装

需要 Orca 1.4.246 或更高版本。在仓库根目录检查可直接加载的插件。

```sh
orca plugin validate ./agentvault --json
orca plugin inspect ./agentvault --json
```

确认标识为 `local.agentvault`、版本为 `0.1.1`。工作进程以当前用户身份运行，有权访问本机文件和进程。读过源码且决定信任后，运行 `orca plugin install ./agentvault --json` 并按提示核对授权。快照未加密，恢复前应暂停 Bot。

## 打包与测试

仓库保留原安装包内的说明。文中提及的安装包和验证证据未随源码提交。0.1.1 已在隔离环境完成桌面升级实测，未验证降级。

在 Linux 上使用 Python 3、Node.js 24、Git 和 unzip。以下命令从仓库根目录运行，打包会覆盖同名 ZIP 和对应摘要，请先另存原件。

```sh
node --test tests/e2e.mjs
python3 tests/package.py
sha256sum -c AgentVault-0.1.1.zip.sha256
```

集成测试使用临时 HOME、模拟 gh 和本地 Git 仓库。升级测试还需在根目录放置原版 `AgentVault-0.1.0.zip`，然后运行 `node --test tests/upgrade.mjs`。测试会检查旧包摘要。

原交付包 `AgentVault-0.1.1.zip` 的 SHA256 为 `2b170c23700d335c10b376593ea9eda9f3860cc322fc6044ad357d25ab83e4d5`。重新打包时文件时间戳可能改变 ZIP 摘要，可逐文件比较解压内容。

Orca 内置测试见插件说明的「验证和开发」，请进入插件副本执行。额外的面板测试只在临时副本中运行。将 `tests/interaction.test.tsx` 和 `tests/late.test.tsx` 复制到副本的 `src/`，在副本的 `src/panel.tsx` 末尾另起一行添加 `export { reset as resetForTest }`。使用 /tmp 下新建的空 HOME，在其中创建空文件 `.av-disposable`，再用隔离配置执行 `orca plugin test`。可选的 `tests/scenes.py` 接受名为 lab 的新临时目录路径，生成用于界面检查的模拟场景副本。
