# 开发与验证

运行时要求见 [package.json](package.json) 的 `engines` 和 `packageManager`。建议使用 Node.js 24，并使用仓库指定的 pnpm。请在独立目录中构建，避免改变已通过 `link:` 挂载的桌面插件。

```sh
pnpm install --frozen-lockfile
pnpm run candidate
```

`candidate` 依次构建 Host 与工作台、检查类型、执行 Vitest、检查导出、打包、挂载候选包并验证工具与工作台。输出在 `release/`。打包或刷新文档后再运行安装验证，保证验证的是本次产物。

在部分 Windows 映射盘上，目录联接可以创建，但 Node 读取联接中的 `package.json` 时会报 `UNKNOWN`。在干净目录改用 `pnpm install --frozen-lockfile --node-linker=hoisted --package-import-method=copy` 即可避开目录联接。

## 代码从哪里读起

| 路径 | 职责 |
| --- | --- |
| [cordis.patch.yml](cordis.patch.yml)、[src/index.ts](src/index.ts) | 装配宿主服务、注册右栏 API，管理工作台生命周期 |
| [src/bootstrap.ts](src/bootstrap.ts)、[src/agent.ts](src/agent.ts)、[src/tools.ts](src/tools.ts) | 按会话启用工具、装配 NAI 预设、处理工具参数和回执 |
| [src/core](src/core) | 编译模型请求、估算价格、处理像素、写入执行回执和恢复配方 |
| [src/workbench/app.ts](src/workbench/app.ts)、[web.ts](src/workbench/web.ts) | 连接工具和面板，共用校验、草稿、队列、资料库和原生定时任务 |
| [client/shell.tsx](client/shell.tsx)、[client/panels](client/panels) | 通过 DSH 注入的 React 渲染。工作台预览与保存都使用同源 API |

## 一张图经过哪些步骤

```mermaid
flowchart LR
    A[DSH 会话] --> T[工具注册表]
    B[右侧工作台] --> HTTP[宿主 API]
    T --> W[共享工作台]
    HTTP --> W
    W --> D[草稿与资料库]
    W --> Q[批次快照与串行队列]
    Q --> E[执行器]
    T -->|直接生图或编辑| E
    E --> N[选定的 NovelAI 接口]
    E --> R[本地图片与执行回执]
    R --> G[画廊]
    G -->|从配方新建| D
```

- **编辑**　草稿保存携带基础修订号。并发编辑触发冲突时，用户可以保留本地内容并另存副本。详情见 [DraftSaveQueue](client/draft-save.ts)。
- **报价**　按同一份基础请求生成每组变体，读取一次账户快照，逐组估算。价格未知时保留未知。预估不入队，不为后续请求保留额度。
- **执行**　工作台批次使用幂等键和请求指纹，避免同一次提交因响应丢失而重复入队。直接生图工具等待最终回执。无法确认远端是否执行时，请先检查已有记录。
- **复用**　精确参考按单次请求中的规范化路径复用预处理结果。槽位仍独立参与描述、权重和费用计算。下个请求重新读取文件。可运行 `pnpm run bench:reference` 比较同一张图使用不同路径和相同路径的耗时，脚本先断言载荷一致。
- **恢复**　[PNG 恢复](src/core/recovery.ts)从文本块或 Alpha 隐写中提取生成信息。UI 预览通过内存解析，缺失原始输入时只提供明确的提示词提取选项。生成回执还可用于核对输入文件身份。

## 选用验证命令

| 命令 | 覆盖内容 |
| --- | --- |
| `pnpm run check` | 构建、类型检查、全量测试及构建目录的导出检查。构建会清理 `lib/`，请勿并行执行依赖它的测试。 |
| `pnpm run verify:install` | 在临时目录展开当前版本的 `.tgz`，使用项目依赖挂载插件，跑通 DSH 工具、工作台 API、队列重挂载和画廊回读。模拟图像服务仅监听随机回环端口。 |
| `pnpm run verify:ui` | 在隔离页面中挂载真实的客户端构建产物，拦截网络，覆盖深浅主题、宽屏和窄栏，报告写入 `.nai-verification/`。 |

浏览器测试使用 Playwright Chromium。首次运行可执行 `pnpm exec playwright install chromium`，也可将 `NAI_VERIFY_BROWSER` 指向已有 Chromium、Chrome 或 Edge 的可执行文件。将 `NAI_VERIFY_REACT` 设为 `18` 或 `19` 可选择工作台宿主。

## 使用桌面运行时

设置 `NAI_PRESET_DESKTOP_EXECUTABLE` 为官方 DSH 的 Electron 可执行文件路径。探针会寻找归档或展开的桌面运行时。仅在非标准布局下需要将 `NAI_SCOPE_HOST_MANIFEST` 指向桌面运行时的 `dsh/package.json`。

```powershell
$env:NAI_PRESET_DESKTOP_EXECUTABLE = Join-Path $env:ProgramFiles 'DeepSeek Harness\DeepSeek Harness.exe'
pnpm run candidate
pnpm run verify:desktop
```

预设集成测试使用独立 profile 验证加载、继承和作用域隔离。没有桌面运行时的环境会跳过该组。`verify:desktop` 另用官方桌面 CLI 将候选包安装到临时的 `DSH_HOME`，需要能下载 npm 依赖。它先后启动两个 Electron 的 Node 进程，检查安装准入、客户端模块、工作台鉴权、原生工具和 PTC 绑定。

单次计划由宿主到点投递。测试会话核对指令，再用预设参数调用生图工具。本地服务返回合成图片，检查指定接口只收到一次提交、回执可恢复。重启后核对画廊、草稿和暂停计划。全程无需模型或真实生图令牌。

如果个人桌面端正在引用 `release/` 里的本地包，用 `pnpm pack --pack-destination release/check` 把同版本的下一次构建放到单独目录。将新包路径作为第一个参数分别传给 `pnpm run verify:install`、`pnpm run verify:desktop` 和 `pnpm run market:entry`，保留原安装源和对应的校验值。

发布前另按 [安装说明](INSTALL.md)在独立桌面环境确认插件入口、工作台和完整重启。运行自动化验证时无需提供真实密钥。请用测试数据报告问题，避免上传真实令牌、个人工作台和带有私人提示词的原图。

## 准备市场条目

`pnpm run market:entry` 读取已打包的清单，在 `release/dsh-market/data/plugins/` 生成双语条目。命令只写本地文件。由于 Git 仓库不含构建好的 `lib/`，条目固定指向对应 GitHub Release 的 `.tgz`。

发布后确认标签中的清单、附件名和下载文件的 SHA256 与本地验收包一致，用下载的包在干净环境复测。为仓库添加 `dsh-plugin` 主题，再按 [awesome-dsh-plugin 贡献指南](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/blob/main/contributing.md)仅提交生成的 YAML。升级时同步修改条目的固定下载链接。
