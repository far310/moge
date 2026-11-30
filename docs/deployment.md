# 墨格生产部署手册

## 选哪种方式

| 方式 | Web 和 API | 协作和后台任务 | 适合 |
| --- | --- | --- | --- |
| Vercel + 服务器 | Vercel 的 Next.js 项目 | 一台服务器运行 Hocuspocus 和 Worker | 希望通过 Git 自动构建 Web、使用 Vercel 发布和回退 |
| 服务器自托管 | 服务器上的 Next.js 容器 | 同一台服务器上的独立容器 | 希望用一套 Compose 管理发布、代理、日志和运行成本 |

两种方式都使用 Supabase PostgreSQL 和私有 Storage。两种方案都需要常驻的 Hocuspocus 和 Worker。Vercel Functions 无法承载本项目的 WebSocket 服务端，Worker 则需要持续运行以补验支付订单并清理过期数据。AI 请求走 Web API，发布后要单独验证模型调用。协作当前运行单实例，增加实例前需要实现跨实例 Yjs 同步。[Vercel WebSocket 说明](https://vercel.com/kb/guide/do-vercel-serverless-functions-support-websocket-connections) · [墨格部署进程](../README.md#部署进程)

## 上线前准备

1. **代码和服务器**。准备含本次改动及 `pnpm-lock.yaml` 的 Git 提交或发布标签。准备一台安装 Docker Engine、Compose v2 和宿主机 Caddy 的 Linux 服务器。若直接在服务器构建镜像，构建也会消耗内存和磁盘，资源紧张时可在 CI 构建后拉取镜像。
2. **域名和网络**。以下用 `resume.example.com` 作为唯一正式站点，`collab.example.com` 作为协作端点，请全部换成实际域名。服务器放行公网 80 和 443，Web 和协作的容器端口继续绑定到宿主机回环地址。SSH 按服务器的管理方式限制访问。服务器与 Vercel Functions 尽量选靠近 Supabase 数据库的区域，并实测往返延迟。
3. **数据库与私有文件**。建独立生产 Supabase 项目，创建私有桶 `moge-private`。从 Supabase Connect 复制支持会话的连接串。服务器可达数据库 IPv6 时使用 Direct，IPv4 环境可选择 Session pooler。协作依赖 PostgreSQL `LISTEN/NOTIFY`，其连接必须保留会话。保持 TLS 证书校验，数据库连接用户需有权创建并维护 `moge` schema。预发布环境另用数据库、桶、密钥和固定域名。[Supabase 连接说明](https://supabase.com/docs/guides/database/connecting-to-postgres) · [项目环境变量模板](../.env.example)
4. **钱包与业务服务**。准备管理员 EVM 钱包地址和 Reown 项目 ID，把正式站点加入 Reown 允许的域名。只填管理员钱包的公开地址，钱包私钥留在钱包。启用 AI 或会员收款时，在 `/admin` 配置 AI 服务商和模型、链 RPC、币种与收款地址，使用对应的测试功能核对接入。

### 环境变量

在服务器仓库根目录首次创建环境文件，然后用编辑器填写。Vercel 方案也需要这份文件给外部服务使用。

```sh
cp .env.example .env.production
chmod 600 .env.production
openssl rand -hex 32
openssl rand -hex 32
```

两次随机输出分别填写 `ENCRYPTION_KEY` 和 `COLLAB_SECRET`。已有生产环境沿用原值。将环境文件和密钥存入独立的密钥管理或加密备份。

| 变量 | 生产值与用途 |
| --- | --- |
| `APP_ORIGIN` | `https://resume.example.com`。Web 与协作使用同一值，影响浏览器来源校验 |
| `NEXT_PUBLIC_APP_ORIGIN` | 同一个正式 HTTPS 地址，构建时写入钱包元信息、canonical、站点地图和分享卡片 |
| `COLLAB_PUBLIC_URL` | `wss://collab.example.com`，浏览器连接的协作地址 |
| `DATABASE_URL`、`DATABASE_SSL` | 生产 PostgreSQL 连接串和 `true`，由 Web、迁移、协作、Worker 使用 |
| `COLLAB_SECRET` | Web 和协作共用的随机签名密钥 |
| `ENCRYPTION_KEY` | 64 位十六进制字符串，用于加密已保存的 AI 设置 |
| `ADMIN_WALLET`、`NEXT_PUBLIC_REOWN_PROJECT_ID` | 管理员公开地址、Reown 项目 ID |
| `SUPABASE_URL`、`SUPABASE_SERVICE_ROLE_KEY`、`SUPABASE_STORAGE_BUCKET` | Supabase API 地址、服务端访问密钥、私有桶名 |

只在浏览器需要的配置上使用 `NEXT_PUBLIC_`。更改公开域名或 Reown 项目 ID 后重新构建。若迁移命令来自本地终端，先确认实际注入的连接串指向本次目标库，因为仓库脚本也会尝试读取 `.env.local`。

## 方案 A · Web 部署到 Vercel

1. 在 Vercel 导入 Git 仓库。根目录用当前项目根目录，Framework Preset 选择 Next.js，Node.js 选择 22.x，与 `.nvmrc` 的主版本一致。保留项目默认的 `pnpm build` 构建流程，它会按仓库配置使用 Webpack。安装使用锁文件。生产分支指向明确的发布分支。[Vercel Node.js 版本](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions)
2. 给 Vercel Production 环境填入上表变量，`COLLAB_HOST` 和 `COLLAB_PORT` 由服务器 Compose 管理。将 `resume.example.com` 绑定到 Vercel，按 Domains 页面显示的 DNS 记录配置，将 `collab.example.com` 解析到服务器。生产环境变量变更后重新部署。[Vercel 环境变量](https://vercel.com/docs/environment-variables) · [Vercel 自定义域名](https://vercel.com/docs/domains/working-with-domains/add-a-domain)
3. 在服务器检出与 Vercel 同一发布版本，填好 `.env.production`，仅启动协作和 Worker。Compose 会先运行一次 `migrate` 来迁移并补齐内置模板和主题。首次发布或有迁移的版本，在开放新 Web 流量前确认迁移退出码为 0。

   ```sh
   docker compose --env-file .env.production -f compose.production.yaml build collaboration
   docker compose --env-file .env.production -f compose.production.yaml up -d collaboration worker
   docker compose --env-file .env.production -f compose.production.yaml ps -a
   docker compose --env-file .env.production -f compose.production.yaml logs --tail=100 migrate collaboration worker
   ```

4. 在服务器 Caddy 配置中使用仓库示例的 `collab.example.com` 站点块，改成实际域名。Vercel 负责主站 HTTPS。验证服务器 WSS 之后，再发布或提升同版本的 Vercel 构建。若生产分支启用了自动发布，涉及数据库迁移时把合入生产分支安排在数据库就绪后，并先确认迁移兼容仍在接收流量的旧版本。
5. 普通 PR 预览适合浏览 UI。测试登录、云保存或协作时，使用固定预发布域名和独立资源，让该域名同时匹配预发布 Web 与协作服务的 `APP_ORIGIN`。避免把生产数据库或密钥配置到 Vercel Preview。[Vercel 环境变量作用域](https://vercel.com/docs/environment-variables)

Vercel 每个运行实例都可能创建 PostgreSQL 连接池，当前代码每池上限为 8。上线后观察 Supabase 活跃连接和连接超时。也要检查 Vercel Functions 的请求体与执行时长上限，重点实测含附件的保存和耗时 AI 请求。[数据库连接池](../server/db/index.ts) · [Vercel Functions 限制](https://vercel.com/docs/functions/limitations)

## 方案 B · 服务器自托管

新服务器可按[服务器自托管手册](self-hosting.md)完成环境安装、首次上线、维护与回退。

1. 将 `resume.example.com` 与 `collab.example.com` 均解析到服务器。检出要发布的 Git 提交并填好 `.env.production`。可另设 `MOGE_IMAGE_TAG` 为发布标签或提交短哈希，以便保留旧镜像。
2. 从仓库根目录执行构建和启动命令。检查 `migrate` 显示 `Exited (0)`，`web` 为 `healthy`，协作和 Worker 正在运行。迁移异常时先看日志并修复失败原因，依赖它的容器会等待迁移成功。

   ```sh
   docker compose --env-file .env.production -f compose.production.yaml build
   docker compose --env-file .env.production -f compose.production.yaml up -d
   docker compose --env-file .env.production -f compose.production.yaml ps -a
   docker compose --env-file .env.production -f compose.production.yaml logs --tail=100 migrate web collaboration worker
   ```

3. 把 [Caddy 示例](../deploy/Caddyfile.example) 的两个站点块合入宿主机 Caddyfile 并替换域名。主站转到 `127.0.0.1:3000`，协作转到 `127.0.0.1:1234`。调整了 `MOGE_WEB_PORT` 或 `MOGE_COLLAB_PORT` 时同步改代理端口。保留示例的请求体大小限制和访客 IP 覆盖行为。Caddy 负责证书和 WebSocket 转发。[Caddy 自动 HTTPS](https://caddyserver.com/docs/automatic-https) · [Caddy 反向代理](https://caddyserver.com/docs/caddyfile/directives/reverse_proxy)

   使用常见的 Linux 包安装路径和 systemd 服务时执行：

   ```sh
   sudo caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
   sudo systemctl enable --now caddy
   sudo systemctl reload caddy
   ```

## 上线验收

```sh
curl -fsS https://resume.example.com/api/health
curl -fsS https://resume.example.com/robots.txt
curl -fsS https://resume.example.com/sitemap.xml
curl -fsSI https://resume.example.com/brand/share-card.png
```

- `/api/health` 应返回 `{"ready":true}`。它只检查 Web 和数据库。检查站点地图、canonical 和卡片图是否都指向正式域名。
- 用测试钱包签名登录，创建云端简历，上传一张测试照片，刷新确认内容与照片可读。用无痕窗口打开公开短链接，检查 PDF 权限、微信扫码、撤销分享后的访问反馈。
- 用两个测试钱包打开同一协作简历。浏览器网络面板中的 WSS 握手应成功，两个客户端能看到对方的修改，刷新后内容仍在。用测试文档演练协作进程短时重启后的重连和保存。
- 用管理员钱包验证 `/admin`，启用 AI 或支付时分别验收模型请求、订单确认和重试。支付用独立测试环境和测试资产。用真实客户端核对 X、微信等外部平台的卡片或转发效果。

## 日常监控、更新与回退

- **监控**。从服务器外探测主站健康接口。观察 Web 的 5xx、延迟，协作断连，Worker 重启与错误，Supabase 活跃连接，服务器 CPU、内存和磁盘。Compose 健康检查会标记容器异常，应用层异常仍需根据告警和日志处理。WSS 异常先检查协作域名证书、`COLLAB_PUBLIC_URL`、两端 `COLLAB_SECRET`、来源和数据库连接方式。
- **备份**。分别保留 PostgreSQL 恢复点、私有桶对象和 `ENCRYPTION_KEY`。数据库备份里的 Storage 元数据无法恢复对象文件。恢复先在隔离环境演练，验证登录、简历、照片和已加密配置都可用。[Supabase 备份范围](https://supabase.com/docs/guides/platform/backups)
- **更新**。在预发布跑一次迁移和上线验收。记录旧提交、镜像标签、Vercel 部署 ID 和数据库恢复点。正式更新时按上面对应方案部署同一版本，观察迁移、容器和 Web 指标。单实例协作重启会短时断线，安排低流量窗口。
- **回退**。数据库仍兼容旧应用时，Vercel 回退至上一可用部署，服务器切回原镜像标签并按原方案重建容器。若新旧版本的协作协议或配置有差异，同时回退协作与 Worker。应用回退不会反转数据库迁移。遇到不兼容迁移，优先评估前向修复，再按已演练的恢复方案决定是否使用数据库恢复点，恢复前核算恢复点之后的新写入。[Vercel 回滚](https://vercel.com/docs/deployments/instant-rollback)
