# 墨格 MOGE

把经历，写成一张能投的纸。

基于墨格品牌资源的简历平台。保留无需账号的本地工作台，并提供钱包账号、云端多份简历、实时协作、可控制的分享、永久 VIP、高级模板、AI 与独立管理后台。

## 快速开始

需要 Node.js 22.13+、pnpm 9+。纯本地编辑不需要外部凭据：

```sh
nvm use
pnpm install
pnpm dev
```

访问 http://127.0.0.1:3000 。生产运行使用 `pnpm build` 和 `pnpm start`。钱包等 `NEXT_PUBLIC_*` 变量会进入前端构建，修改后应重新构建。

本地开发使用 Webpack 热更新，避开 Turbopack 在浏览器加载脚本期间收到新版本时可能触发的连续整页重载。
需要缩短本地首次编译时，可以用 `pnpm dev:turbo` 启动工作台。

## 功能

- 本地简历新建、搜索、复制、删除、卡片与 TanStack Table 视图；MD / JSON 导入与完整备份。
- 名称可选：手填名称优先，否则取 Markdown 首个一级标题；无标题使用“未命名简历”。正文后续改动不自动改名。
- Tiptap 可视化、Markdown 源码、A4 预览、左右容器、图标、高亮、表格、照片、主题、字体、行距、留白、受限 CSS、单页压缩。
- Markdown、PNG、分页图片 PDF 导出；本地编辑器另支持浏览器打印为可选中文字的 PDF。
- 钱包连接后签名登录；简历与版本保存到云端空间。
- 云端 Yjs 原稿、多人光标、自动合并、保存确认；Markdown 源码采用可续期独占会话。
- 最近 30 个云端版本；容量包含原稿、历史、附件与发布快照。保存失败保留本机草稿，可下载保护副本。
- 预览链接免登录，展示所有者主动发布的快照；编辑链接须登录，修改原稿。关闭后撤销访问，重新开启沿用原链接；PDF 单独开关。
- 免费默认 3 份 / 10MB；永久 VIP 默认 50 份 / 100MB，并解锁全部高级模板。额度可在后台调整。
- 可配置 EVM 稳定币支付，初始金额 1 枚；订单长期有效、可取消、锁定创建时参数。服务端精确核验到账与确认数后开通永久 VIP，异常进入人工处理。
- AI 诊断、润色、翻译分任务配置；提交前确认服务商和范围，结果对比后确认替换；失败不扣账户次数，平台预算独立计算。
- 分享访问 / PDF 请求 / 来源统计，所有者只看本简历；管理员查看平台汇总。
- 固定管理员钱包后台：模板 / 主题草稿预览发布、系统配置即时生效、密钥遮罩、用户 VIP、订单补验及审计。

## 云端配置

复制 `.env.example` 为 `.env.local`，填写真实环境值；不要提交密钥。脚本读取 `.env.local`，也可通过进程环境注入。

| 变量                                         | 用途                                                        |
| -------------------------------------------- | ----------------------------------------------------------- |
| `DATABASE_URL` / `DATABASE_SSL`              | Supabase PostgreSQL 的直接或 session pooler 连接 / TLS 校验 |
| `APP_ORIGIN`                                 | 唯一允许的站点 Origin，包含协议和端口                       |
| `NEXT_PUBLIC_APP_ORIGIN`                     | 同一站点地址，用于钱包元信息、SEO 标准链接和社交卡片          |
| `NEXT_PUBLIC_REOWN_PROJECT_ID`               | Reown 项目标识；在 Reown 配置本站域名                       |
| `ADMIN_WALLET`                               | 固定管理员 EVM 地址；只允许部署配置更换                     |
| `ENCRYPTION_KEY`                             | 32 个随机字节的 64 位十六进制值，用于 AI 密钥加密           |
| `COLLAB_SECRET`                              | 至少 32 字符的随机协作令牌密钥，Web 与协作服务一致          |
| `COLLAB_PUBLIC_URL`                          | 运行时配置浏览器可访问的 `wss://` 协作地址（兼容旧 `NEXT_PUBLIC_COLLAB_URL`）                            |
| `COLLAB_HOST` / `COLLAB_PORT`                | 协作服务监听地址与端口；默认 127.0.0.1:1234                 |
| `SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY` | 服务端访问 Supabase Storage                                 |
| `SUPABASE_STORAGE_BUCKET`                    | 已创建的私有桶名，建议 `moge-private`                       |

数据库连接用户应拥有 `moge` schema 及其中的表。运行：

```sh
pnpm db:migrate
pnpm db:seed
```

迁移在独立 `moge` schema 建表，启用 RLS 并撤销 Supabase `anon` / `authenticated` 的直接权限。不要将 `moge` 添加到 Supabase 的公开 API schema。应用使用自己的签名会话及服务端权限检查，不使用 Supabase Auth；Service Role Key 只能放服务端。私有桶会在附件读写时检查，公开桶被拒绝。

迁移由应用维护；新增迁移时同时维护私有表的 RLS 和授权限制。种子脚本仅新增缺失的内置主题和模板，不覆盖后台修改。

### 本地 PostgreSQL

`compose.yaml` 只提供开发数据库，密码通过 shell 的 `LOCAL_DB_PASSWORD` 注入：

```sh
docker compose up -d
```

本机连接端口为 54329；将对应连接字符串填入 `.env.local`，本地数据库设置 `DATABASE_SSL=false`。集成测试会创建随机命名的临时数据库，连接用户需有 CREATEDB 权限；脚本拒绝远程数据库。

## 部署进程

自己的服务器从零上线见[服务器自托管手册](docs/self-hosting.md)。方案对比和 Vercel 混合部署见[生产部署手册](docs/deployment.md)。

需要同时运行三个进程：

```sh
pnpm start
pnpm collab
pnpm worker
```

Web 与协作进程必须共享数据库及协作密钥。协作服务依赖 PostgreSQL LISTEN/NOTIFY，不能使用 transaction pooler。当前部署只支持一个协作实例；没有跨实例 Yjs 广播，不应水平扩容此服务。Web 进程可以独立部署，后台 worker 应作为独立常驻进程运行。

生产使用 HTTPS / WSS 反向代理；转发 WebSocket Upgrade，限制上传 / 请求体大小，并由代理覆盖客户端传来的 `X-Forwarded-For`。`pnpm start` 默认监听 127.0.0.1，在容器需要时可追加 `--hostname 0.0.0.0`。为数据库、私有文件和加密密钥建立配套备份；更换 `ENCRYPTION_KEY` 前必须迁移已加密配置。

管理员签名登录 `/admin` 后配置收款与 AI。保存为新草稿 → 测试 → 发布；旧版本可回滚为新草稿。测试会实际调用配置的 RPC / AI（AI 使用极短的测试内容，可能产生费用）。后台支付配置变更不会改写旧订单；停止旧收款时必须取消相应待支付订单。

### 容器交付

项目提供 `Dockerfile`、`compose.production.yaml` 和宿主机 Caddy 代理示例 `deploy/Caddyfile.example`。正式环境复制 `.env.example` 为 `.env.production` 并填写对应资源，设置 `APP_ORIGIN` 与 `NEXT_PUBLIC_APP_ORIGIN` 为同一个 HTTPS 站点，`COLLAB_PUBLIC_URL` 为外部可访问的 WSS 地址。

```sh
docker compose --env-file .env.production -f compose.production.yaml build
docker compose --env-file .env.production -f compose.production.yaml up -d
docker compose --env-file .env.production -f compose.production.yaml ps -a
```

构建时只传入公开的钱包项目 ID 和站点地址，`.dockerignore` 排除环境文件和本地依赖；服务端密钥在运行时注入。镜像以 Node 24 的非 root 用户运行。`migrate` 先迁移并补齐缺失的内置主题 / 模板，成功后才启动 Web、协作和 worker，失败则阻止依赖服务启动；已有模板不会被种子覆盖。`/api/health` 仅判断 Web 与数据库是否就绪，失败返回 503，不代表钱包、文件、AI 或支付已验收。worker 停止时完成当前任务再关闭数据库连接。

两个应用端口仅绑定宿主机 localhost；将代理示例的域名替换后，由宿主机 Caddy 提供 HTTPS / WSS，转发 WebSocket，并覆盖客户端传来的访客 IP。若使用其他代理，保留同样的请求体限制与头处理。协作服务保持单实例。部署使用 Supabase 外部数据库与私有文件，不在该 Compose 中创建生产数据库。

`MOGE_ENV_FILE` 可改运行环境文件路径，`MOGE_IMAGE_TAG` 可设置镜像版本，`MOGE_WEB_PORT` / `MOGE_COLLAB_PORT` 可调整宿主机端口（同时修改代理）。`MOGE_NODE_IMAGE` 可选择同一 Node 24 官方镜像的其他发布源，例如 `public.ecr.aws/docker/library/node:24-bookworm-slim`。更新镜像前备份数据库和加密密钥；应用回退不会自动回退数据库迁移。更改 `NEXT_PUBLIC_*` 后必须重新构建，运行时只改环境文件不会改写浏览器包。

本地容器交付验收可单独运行，不使用生产库：

```sh
docker build --build-arg NEXT_PUBLIC_APP_ORIGIN=http://localhost:3004 -t moge-platform:smoke .
pnpm test:deployment
```

验收脚本要求 `.env.local` 指向本机 PostgreSQL，并拥有创建临时库的权限。它占用 3004 / 12350 测试端口，用临时钱包和随机密钥验证迁移启动、就绪 / 故障 / 恢复、重复种子保留后台草稿、实际签名 API 与 WebSocket 保存、非 root 运行和正常停机；结束后清理自己的容器、临时数据库和密钥文件。不占用原有 3000 / 1234 服务。

部署行为依据 [Next.js 自托管说明](https://nextjs.org/docs/app/guides/self-hosting)、[Compose 启动依赖说明](https://docs.docker.com/compose/how-tos/startup-order/) 和 [Caddy 反向代理说明](https://caddyserver.com/docs/caddyfile/directives/reverse_proxy)。

## 检查

```sh
pnpm typecheck
pnpm test
pnpm test:integration
pnpm exec playwright install chromium
pnpm test:e2e
```

集成测试使用本地真实 PostgreSQL、实际钱包签名和实际双客户端 WebSocket；RPC 与 AI 是明确标记的本地测试服务，不转账、不访问外部 AI。它会自动创建并清理自己的临时数据库。

需要本地已登录界面验收时可运行 `pnpm exec tsx scripts/ui-fixture.ts`。它仅允许本机数据库，新建临时库并用临时钱包真实签名；localhost:3003/owner 和 /peer 分别进入所有者 / 协作者测试会话，Web 在 localhost:3002。结束后清理临时库，不读取 127.0.0.1:3000 的用户本地简历。不要在生产环境运行此测试脚本。

Playwright 测试使用独立上下文及示例内容，不读取用户浏览器真实简历。可用 `MOGE_BASE_URL`、`MOGE_EXTERNAL_SERVER=1`、`MOGE_CHROMIUM_PATH` 指定服务与 Chromium。

若 macOS 拒绝启动 Chromium 子进程，可用官方 Linux 浏览器容器运行同一套测试（需 Docker，Web 服务须已启动）：

```sh
pnpm test:e2e:container resume.spec.ts
```

此命令仅挂载测试、配置、依赖和结果目录；不挂载环境密钥。容器内使用 localhost 转发，保留浏览器安全上下文，结果保存在 `test-results/`。容器镜像与 Playwright 版本需一致。

另一个终端启动上述 `scripts/ui-fixture.ts` 后，可自动验收两个独立签名钱包的协作与后台权限：

```sh
MOGE_CLOUD_FIXTURE=1 MOGE_PROXY_TARGET=http://host.docker.internal:3002 pnpm test:e2e:container admin.spec.ts cloud.spec.ts
```

这套测试只针对 fixture 的临时数据库；完成后停止 fixture 即清理测试库。默认浏览器测试会跳过依赖 fixture 的云端用例。

若测试端口已被其他任务占用，可在 fixture 进程设置 `MOGE_FIXTURE_WEB_PORT`、`MOGE_FIXTURE_AUTH_PORT`、`MOGE_FIXTURE_COLLAB_PORT`；浏览器命令同步设置后两项，并将 `MOGE_PROXY_TARGET` 指向所选 Web 端口。

后台通过 `/admin` 独立访问。系统配置通过 `/admin/settings` 访问，使用标签切换 AI 设置与支付和权益，保存当前标签校验通过后立即生效。新启用或改动的收款连接会核对链 ID、币种和精度，AI 连接会核对模型。离开未保存的表单时会提醒，旧版本保存发生冲突时会保留当前输入。已有订单继续按下单时的收款配置核验。

概览区分累计指标与逐日趋势。用户、订单和公开简历访问卡展示累计值；趋势可查看最近 7 或 30 个上海日历日的访问、下载与 AI 调用，没有记录的日期按零显示。右侧待办直达已筛选的订单列表，下方保留最近 30 个有调用的日期及 AI 费用估算。移动端通过顶部按钮打开管理导航。

后台表格统一使用 [DataGrid](components/ui/table/data-grid.tsx)（HeroUI Table + TanStack Table），提供服务端搜索、筛选、排序和分页、列显隐、列宽调整、舒适/紧凑密度及加载/空/错误状态。分页、筛选与排序写入 URL；单页可选 15 / 30 / 50 条。表单使用 HeroUI 输入框、下拉选择、复选框和标签页，继续由 React Hook Form + Zod 管理校验。

## 数据与当前边界

本地简历位于当前浏览器 `moge.library.v1`；清理浏览器或换设备不会自动恢复。云端未同步草稿按钱包与文档 ID 保存在当前浏览器，可下载保护副本；它们不是云端已保存版本，也不会在切换协作版本时自动覆盖原稿。

云端以 Yjs 文档为权威来源；Markdown 导入、源码提交及导出会规范化写法，不承诺保留原始空格。源码编辑者须保持租约；断线或被撤销权限后不能继续云端写入。

PDF 下载为图片 PDF；分享关闭只能停止后续访问，不能收回已看到或下载的内容。访问量使用短期匿名标识估计，PDF 统计记录授权下载请求，不代表访客最终保存成功；原始事件保留 90 天，日汇总长期保留，不向所有者显示访客身份。

当前登录验证针对普通 EOA 钱包签名；未验收合约钱包 / EIP-1271。支持配置的网络为 Ethereum、Base、Arbitrum、Optimism、Polygon；稳定币支持 USDC、USDT、DAI、USDS，管理员需核对官方合约，平台不做汇率换算或自动退款。

缺少配置时相关入口明确显示未启用。Supabase 真实附件、Reown 钱包连接、真实链上到账和外部 AI 的端到端验收需要对应部署资源，不能由本地测试代替。构建当前保留上游 Wagmi / Viem 未启用的 Tempo 模块依赖警告。

## 目录

- `app/`：路由、布局、页面元数据、API 入口和根 Provider。
- `components/`：按业务分组的界面、公共组件、基础控件和 Lit 组件。
- `features/`：按业务分组的请求、状态、校验、配置和算法。
- `types/`：通用类型及按业务分组的共享契约。
- `config/`、`lib/`、`utils/`：全站静态配置、通用技术适配和纯工具函数。
- `server/`：请求分发、鉴权、安全、数据库、业务服务和协作服务。
- `styles/core/`：全站基础样式。页面与组件样式随各自的业务或控件维护。
- `scripts/` — 迁移、种子、worker 与真实数据库集成验收。
- `tests/` — 单元与浏览器测试。
- `docs/adr/`、`GLOSSARY.md` — 架构决定与领域术语。
- `moge-brand-identity-package/` — 原始设计资源。

新增文件前可查阅[目录与依赖规则](docs/architecture.md)和[样式维护指南](styles/README.md)。`pnpm typecheck` 同时执行目录导入检查。

## 开源许可

墨格自有源代码采用 [MIT 许可证](LICENSE)。使用、修改或分发代码时，请保留版权声明和许可证正文。

墨格的名称、标志及品牌设计资源保留各自权利。第三方依赖和素材继续适用各自的许可，见仓库内对应许可文件。用户上传的简历和社区投稿由各自权利人授权。
