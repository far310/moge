# 墨格服务器自托管手册

## 用 Docker 在同一台服务器运行 PostgreSQL

在服务器检出源码并按[环境变量示例](#4-检出代码并设置生产环境)配置 `.env.production`。
用 `openssl rand -hex 32` 生成数据库密码，填入下面两处。`postgres` 是数据库在 Docker 内部网络中的服务名。

```dotenv
MOGE_POSTGRES_PASSWORD=替换成生成的密码
DATABASE_URL=postgresql://moge:替换成同一个密码@postgres:5432/moge
DATABASE_SSL=false
```

```bash
sudo ./scripts/deploy.sh --with-postgres
```

脚本构建应用镜像，按需拉取 PostgreSQL 镜像。Compose 等 PostgreSQL 就绪后执行迁移，
然后启动 Web、协作和 Worker。数据库留在 Docker 内部网络，数据保存在
`moge-production-postgres` 命名卷。已有数据卷继续使用初始化时的密码。
首次启动得到空库，已有数据库的数据需要单独迁移。云端照片和附件上传需要配置
Supabase Storage，主站 HTTPS 和协作 WSS 按第 6 节配置。

如果服务器只有预构建的镜像，先导入应用镜像，把两个 Compose 文件放到
`.env.production` 所在目录，将 `MOGE_IMAGE_TAG` 设为导入的镜像标签，然后运行以下命令。

```bash
sudo docker compose --env-file .env.production -f compose.production.yaml -f compose.postgres.yaml pull postgres
sudo docker compose --env-file .env.production -f compose.production.yaml -f compose.postgres.yaml up -d --no-build --pull never
sudo docker compose --env-file .env.production -f compose.production.yaml -f compose.postgres.yaml ps -a
curl -fsS http://127.0.0.1:3000/api/health
```

### 首次上线时导入已有墨格数据

先在源服务器导出。下面以 `moge-development-db` 为例，容器名可用 `docker ps` 查看。
脚本导出 `moge` 和 `drizzle` 两个 schema，包含应用数据和已执行的迁移记录。
应用还在写入时，归档只包含导出开始时可见的数据。正式切换前先停止源端写入，再导出最终归档。

```bash
mkdir -p -m 700 work/db-backups
sudo ./scripts/migrate-data.sh export work/db-backups/moge.dump moge-development-db
```

有权直接使用 Docker 时可省略 `sudo`。导出文件只有运行脚本的账户可读写，由该账户通过 SSH
传输到生产服务器。只导入可信来源的归档。若源端使用了 Supabase Storage，照片和附件对象
需要另行迁移或继续使用原私有桶。沿用源端的 `ENCRYPTION_KEY`，以便读取已加密的设置。

在生产服务器填好同机 PostgreSQL 的 `.env.production`，然后**先导入，再运行部署脚本**。
下例假设归档放在项目的 `work/db-backups/moge.dump`。

```bash
cd /opt/moge
sudo ./scripts/migrate-data.sh import work/db-backups/moge.dump
sudo ./scripts/deploy.sh --with-postgres
```

导入脚本只启动 PostgreSQL。目标库已有 `moge` 或 `drizzle` schema 时会退出，适用于尚未运行
应用初始化的目标库。恢复在一个事务内完成，失败后可保留目标库并重试。部署时会接着执行源库
尚未应用的迁移。部署成功后，使用原有钱包登录，检查已有简历是否能打开和编辑。

## 首次上线只走这四步

下面按 **一台 Ubuntu 服务器 + Supabase** 来部署。先把网站跑起来，AI 和支付可以之后再开。

1. **准备资源。** 一台能 SSH 登录的服务器、两个指向服务器 IP 的子域名（网站和协作）、一个 Supabase 项目、一个 Reown 项目和管理员钱包地址。[准备清单](#1-准备服务器域名和服务账号)
2. **把代码和配置放到服务器。** 安装 Docker 和 Caddy，拉取仓库，再从 `.env.example` 复制出 `.env.production`，按示例填上域名和密钥。[安装命令](#2-安装-docker-和-caddy) · [环境变量示例](#4-检出代码并设置生产环境)
3. **启动墨格。** 在仓库目录用下面的命令构建、迁移并启动。[怎么看启动成功](#5-构建迁移和启动)
4. **让公网能打开。** 把 Caddy 示例里的两个域名换成自己的，加载配置。用浏览器打开主站，试一次登录、保存和协作。[配置 Caddy](#6-配置-https-与-wss) · [验收清单](#7-验收上线)

```bash
sudo ./scripts/deploy.sh
```

## 详细步骤与维护

以下命令以 Ubuntu 24.04 LTS 为例。墨格的 Web、实时协作和 Worker 运行在服务器，数据库和私有照片存储由 Supabase 提供。

```text
用户 ── HTTPS ── resume.example.com ── Caddy ── 127.0.0.1:3000 ── Web
浏览器 ── WSS ── collab.example.com ── Caddy ── 127.0.0.1:1234 ── 协作
后台任务                                      ── Worker
Web、协作、Worker                              ── Supabase PostgreSQL
Web、Worker                                    ── Supabase 私有存储
```

## 1. 准备服务器、域名和服务账号

| 项目 | 需要准备 |
| --- | --- |
| Linux 服务器 | 公网 IP、SSH 登录和 sudo 权限。服务器上直接构建时可先按 2 vCPU、4 GB 内存、40 GB 磁盘试配。这是起点，构建内存和并发容量应以实测为准 |
| 两个域名 | `resume.example.com` 主站和 `collab.example.com` 协作。下文所有示例域名都换成你的真实域名 |
| Git 仓库 | 可拉取的仓库 SSH 地址及要上线的提交或标签。私有仓库给服务器配置只读部署密钥 |
| Supabase | 一个正式项目、PostgreSQL 连接串、项目 URL、服务端 Storage 密钥、私有桶 |
| 钱包 | Reown 项目 ID、管理员 EVM 钱包的公开地址，管理员保管对应的签名钱包 |
| 可选业务配置 | AI 模型服务凭据、支付 RPC 与收款地址，部署后通过墨格后台配置 |

在 DNS 控制台添加两条 A 记录指向服务器公网 IPv4。使用 DNS 服务商的代理功能时，首次部署可先设为仅 DNS 解析，直接验证 Caddy 的证书和协作连接。只有服务器 IPv6 可达时才为域名添加 AAAA 记录。

云安全组和主机防火墙允许公网访问 TCP 80 和 443。SSH 按你的管理网络放行。应用端口 3000 和 1234 继续绑定回环地址。若服务器已有 Nginx、面板或其他入口代理监听 80 和 443，沿用现有入口并按第 6 节配置转发，或者先安排入口切换。安装 Caddy 前检查端口。

```bash
sudo ss -ltnp '( sport = :80 or sport = :443 or sport = :3000 or sport = :1234 )'
df -h /
free -h
```

## 2. 安装 Docker 和 Caddy

已安装 Docker 和 Compose 的服务器可直接运行版本检查。在新 Ubuntu 服务器上，从 Docker 官方 APT 源安装 Docker Engine、Buildx 和 Compose 插件。[Docker Ubuntu 安装说明](https://docs.docker.com/engine/install/ubuntu/)

```bash
sudo apt update
sudo apt install -y ca-certificates curl git openssl gnupg dnsutils
sudo install -m 0755 -d /etc/apt/keyrings
sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
sudo chmod a+r /etc/apt/keyrings/docker.asc

sudo tee /etc/apt/sources.list.d/docker.sources >/dev/null <<APT
Types: deb
URIs: https://download.docker.com/linux/ubuntu
Suites: $(. /etc/os-release && echo "${UBUNTU_CODENAME:-$VERSION_CODENAME}")
Components: stable
Architectures: $(dpkg --print-architecture)
Signed-By: /etc/apt/keyrings/docker.asc
APT

sudo apt update
sudo apt install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
sudo systemctl enable --now docker
sudo docker compose version
sudo docker run --rm hello-world
```

使用 Caddy 官方软件源安装宿主机代理。Caddy 软件包会启动 systemd 服务。[Caddy Ubuntu 安装说明](https://caddyserver.com/docs/install#debian-ubuntu-raspbian)

```bash
curl -fsS https://dl.cloudsmith.io/public/caddy/stable/gpg.key |
  sudo gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
curl -fsS https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt |
  sudo tee /etc/apt/sources.list.d/caddy-stable.list >/dev/null
sudo chmod a+r /usr/share/keyrings/caddy-stable-archive-keyring.gpg /etc/apt/sources.list.d/caddy-stable.list
sudo apt update
sudo apt install -y caddy
caddy version
```

项目镜像自带 Node 和 pnpm。以下应用命令均在服务器的 Bash 中运行，Docker 命令统一用 `sudo`。

## 3. 配置 Supabase 和 Reown

1. 在 Supabase 创建正式项目。从 **Connect** 复制 Direct 或 **Session pooler** 连接串并填写真实数据库密码。IPv4-only 服务器通常使用 Session pooler。协作进程通过同一 PostgreSQL 会话执行 `LISTEN/NOTIFY`，需要会话连接。数据库密码含 `@`、`#`、`/` 等字符时，按 URL 规则编码密码部分。保留 `DATABASE_SSL=true`。数据库角色需要能创建并维护 `moge` schema。[Supabase 连接方式](https://supabase.com/docs/guides/database/connecting-to-postgres)
2. 在 Supabase **Storage** 创建 `moge-private` 桶并保持为 Private。在项目设置复制项目 URL 及仓库环境模板所需的服务端密钥 `SUPABASE_SERVICE_ROLE_KEY`。保持 `moge` schema 在 Supabase Data API 的公开 schema 列表之外。
3. 在 Reown 控制台准备项目 ID，把正式主站域名加入项目的允许列表。确认管理员钱包可以正常签名，配置时使用公开地址。

## 4. 检出代码并设置生产环境

```bash
sudo install -d -o "$(id -un)" -g "$(id -gn)" /opt/moge
git clone 'git@github.com:YOUR_ACCOUNT/YOUR_REPO.git' /opt/moge
cd /opt/moge
git switch --detach YOUR_RELEASE_TAG_OR_COMMIT
git rev-parse --short HEAD
```

把 Git 地址和发布版本替换为你的实际值。首次部署创建配置文件，已有生产文件直接编辑。

```bash
umask 077
cp -n .env.example .env.production
chmod 600 .env.production
openssl rand -hex 32
openssl rand -hex 32
nano .env.production
```

把两次随机输出分别填入 `ENCRYPTION_KEY`、`COLLAB_SECRET`。配置示意如下，带 `REPLACE_` 的值都需要替换。

```dotenv
APP_ORIGIN=https://resume.example.com
NEXT_PUBLIC_APP_ORIGIN=https://resume.example.com
COLLAB_PUBLIC_URL=wss://collab.example.com
DATABASE_URL='REPLACE_WITH_DIRECT_OR_SESSION_CONNECTION_STRING'
DATABASE_SSL=true
SUPABASE_URL=https://REPLACE_WITH_PROJECT_REF.supabase.co
SUPABASE_SERVICE_ROLE_KEY='REPLACE_WITH_SERVER_KEY'
SUPABASE_STORAGE_BUCKET=moge-private
ENCRYPTION_KEY='REPLACE_WITH_FIRST_RANDOM_VALUE'
COLLAB_SECRET='REPLACE_WITH_SECOND_RANDOM_VALUE'
ADMIN_WALLET='REPLACE_WITH_PUBLIC_EVM_ADDRESS'
NEXT_PUBLIC_REOWN_PROJECT_ID='REPLACE_WITH_PROJECT_ID'
MOGE_IMAGE_TAG=REPLACE_WITH_RELEASE_TAG
```

- 两个 Origin 填同一个主站的 HTTPS origin，省略尾部斜杠、路径和查询参数。协作地址使用 WSS。更改 `NEXT_PUBLIC_APP_ORIGIN` 或 Reown 项目 ID 后重建镜像，SEO、分享卡片和钱包会继续使用镜像构建时的公开配置。
- `MOGE_IMAGE_TAG` 填提交短哈希或可用作 Docker tag 的发布编号，每次发布换一个。保留稳定版本的镜像标签供回退。
- `COLLAB_HOST` 和 `COLLAB_PORT` 在容器内部由 Compose 设置。如果宿主机端口发生冲突，设置 `MOGE_WEB_PORT` 和 `MOGE_COLLAB_PORT`，并在 Caddy 上改为对应端口。
- 服务端密钥留在环境文件和加密备份中。后续升级沿用 `ENCRYPTION_KEY` 和 `COLLAB_SECRET`，其中加密密钥丢失会导致先前保存的加密配置无法解密。

实际变量和容器配置见[环境模板](../.env.example)和[生产 Compose](../compose.production.yaml)。

## 5. 构建、迁移和启动

从 `/opt/moge` 运行部署脚本。有权限直接访问 Docker 时可省略 `sudo`。

```bash
sudo ./scripts/deploy.sh
```

脚本静默校验配置、构建应用共用镜像，然后启动服务，等待 Web 健康检查并显示容器状态。
迁移或启动失败时返回非零退出码。查看详细日志时，同机数据库部署需加上 `-f compose.postgres.yaml`。

```bash
sudo docker compose --env-file .env.production -f compose.production.yaml logs --tail=100 migrate web collaboration worker
```

预期结果如下。

- `migrate` 一次性建表并补齐缺失的内置主题和模板，最后显示 `Exited (0)`。它保留已有的模板和主题设置。
- `web` 等迁移完成后启动，健康检查通过时显示 `healthy`，本机接口返回 `{"ready":true}`。初始化期间可稍等再查一次。
- `collaboration` 和 `worker` 显示 `Up`。协作日志出现 `MOGE collaboration ready`。Worker 负责支付补验和清理任务，平时可能没有日志。
- 迁移失败时先处理日志里的连接、证书、权限或迁移错误。Web、协作和 Worker 依赖迁移成功后启动。[Compose 服务启动顺序](https://docs.docker.com/compose/how-tos/startup-order/)

## 6. 配置 HTTPS 与 WSS

先设置实际域名变量，确认 `dig` 返回服务器 IP。专用的新服务器可由仓库示例生成 Caddyfile。有已有站点时，在 Caddyfile 内合入示例的两个站点块并替换域名，保留原配置。

```bash
APP_DOMAIN=resume.example.com
COLLAB_DOMAIN=collab.example.com
dig +short A "$APP_DOMAIN"
dig +short A "$COLLAB_DOMAIN"

sudo cp /etc/caddy/Caddyfile "/etc/caddy/Caddyfile.before-moge.$(date +%Y%m%d-%H%M%S)"
sed -e "s/resume\.example\.com/$APP_DOMAIN/g" \
    -e "s/collab\.example\.com/$COLLAB_DOMAIN/g" \
    deploy/Caddyfile.example | sudo tee /etc/caddy/Caddyfile >/dev/null

sudo caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
sudo systemctl enable --now caddy
sudo systemctl reload caddy
sudo journalctl -u caddy -n 80 --no-pager
```

替换示例域名后，主站转发到 `127.0.0.1:3000`，协作转发到 `127.0.0.1:1234`。Caddy 自动申请和续期证书，并转发 WebSocket。继续使用现有代理时，启用两个域名的 HTTPS，为协作保留 WebSocket Upgrade，在代理信任边界覆盖客户端传入的 `X-Forwarded-For`，将主站请求体限制与示例的 `4MB` 对齐。[仓库代理样例](../deploy/Caddyfile.example) · [Caddy 自动 HTTPS](https://caddyserver.com/docs/automatic-https) · [Caddy 反向代理](https://caddyserver.com/docs/caddyfile/directives/reverse_proxy)

## 7. 验收上线

先从服务器以外的设备检查主站和 SEO。把变量中的示例域名换成你的实际域名。

```bash
APP_DOMAIN=resume.example.com
curl -fsS "https://$APP_DOMAIN/api/health"
curl -fsS "https://$APP_DOMAIN/robots.txt"
curl -fsS "https://$APP_DOMAIN/sitemap.xml"
curl -fsSI "https://$APP_DOMAIN/brand/moge-resume-card.png"
```

按以下顺序做一次真实浏览器验收。

1. 访问首页和模板中心，检查模板可见，站点地图和卡片图使用正式域名。用手机打开页面。
2. 用测试钱包签名，创建一份云端简历并上传测试照片。刷新确认正文和照片都能读取。
3. 发布测试简历，复制短链接并在无痕窗口访问。检查 PDF 下载权限、微信扫码、X 分享链接及关闭公开分享后的反馈。
4. 用两个钱包打开同一协作链接。浏览器开发者工具的 Network → WS 应出现协作域名的连接。两个页面都应收到修改，刷新后修改还在。用测试简历验证协作短时重启后的重连和保存。
5. 用管理员钱包打开 `/admin`。使用 AI 时验证一次配置和实际调用。启用支付时先在独立测试环境跑通支付、确认和 Worker 补验。
6. 在实际 X、微信客户端验证卡片和转发。平台结果取决于线上抓取和客户端展示。

健康接口只检查 Web 能否访问数据库。照片、钱包登录、协作、AI 和支付分别按上述流程验收。

## 8. 升级和回退

每次发布保留 **Git 提交、镜像 tag、数据库恢复点、配置备份**。升级前先在测试环境演练迁移。生产宜选低流量时段，协作进程重启会短时断线。若新迁移会影响旧版读写，先安排维护窗口并停止三个常驻应用服务再执行迁移。

```bash
cd /opt/moge
git status --short
git rev-parse HEAD
sudo docker image ls moge-platform
git fetch --tags origin
git switch --detach YOUR_NEW_RELEASE_TAG_OR_COMMIT
nano .env.production
```

将 `MOGE_IMAGE_TAG` 改为新版本，执行第 5 节的构建和启动命令，再跑第 7 节验收。构建发生在更新容器之前，构建失败可保留旧容器继续运行。若迁移失败，先判断数据库是否发生了部分变更，再决定重试或回退。

**应用回退**适用于新数据库仍兼容旧版本的情况。检出旧提交，恢复旧镜像 tag 和与旧版本匹配的配置，保留原有生产加密密钥。明确跳过迁移容器，用已保留的镜像重建三个运行服务。

```bash
cd /opt/moge
git switch --detach YOUR_PREVIOUS_RELEASE_TAG_OR_COMMIT
nano .env.production
sudo docker image inspect moge-platform:YOUR_PREVIOUS_IMAGE_TAG --format '{{.Id}}'
sudo docker compose --env-file .env.production -f compose.production.yaml up -d \
  --no-build --pull never --no-deps web collaboration worker
sudo docker compose --env-file .env.production -f compose.production.yaml ps -a
curl -fsS http://127.0.0.1:3000/api/health
```

回退镜像不会反转数据库迁移。数据库和旧代码不兼容时，先评估前向修复。必须恢复数据时，将数据库和私有桶恢复到隔离环境，核对恢复点之后的写入及对应对象，再安排生产切换。[Docker Compose up 参数](https://docs.docker.com/reference/cli/docker/compose/up/)

### 只发布 Next.js Web 产物

已有完整镜像部署时，可以复用该镜像的 Node 24 运行时，把独立的 Next.js 产物只读挂载到 Web 容器。后续每次上传一个压缩包即可更新网站和 HTTP API。执行前确保现有数据库、协作与 Worker 版本和这次 Web 代码兼容。涉及数据库迁移、协作、Worker 或 Node 运行时的改动时，按完整镜像流程发布。

1. 本机在仓库根目录运行以下命令。构建读取 `.env.production` 中的公开站点地址与 Reown 项目 ID，输出到 `work/web-packages/`。默认目标为 `linux/amd64`，ARM64 服务器追加参数 `linux/arm64`。

   ```bash
   ./scripts/package-web.sh 20261202
   ```

2. 首次使用时，把 `compose.web-release.yaml` 和 `scripts/deploy-web.sh` 放到服务器的现有 Compose 部署目录，保留相同的目录结构和生产配置。以后上传压缩包，在服务器执行以下命令。同机 PostgreSQL 部署在包路径前加 `--with-postgres`。

   ```bash
   sudo bash scripts/deploy-web.sh /tmp/moge-web-20261202-linux-amd64.tar.gz
   ```

脚本解包到 `work/web-releases/`，打印实际发布目录，仅重建 Web，并等待健康检查通过。需要回退到上一个 Web 发布包时，把上次打印的解包目录作为同一条部署命令的参数。要切回镜像内的 Web，在服务器运行以下命令。同机 PostgreSQL 部署追加原有的 `-f compose.postgres.yaml`。

```bash
sudo docker compose --env-file .env.production -f compose.production.yaml up -d --no-deps --no-build --pull never --force-recreate --wait web
```

## 9. 备份和日常排查

- **备份**。配置 Supabase 数据库备份或 PITR，并为私有桶做独立的对象备份，保留对象路径。PostgreSQL 备份包含 Storage 元数据，对象文件需要从对象备份恢复。单独保存加密后的生产环境文件、`ENCRYPTION_KEY`、Caddy 配置与发布版本。定期把恢复点还原到隔离环境，检查简历、照片和加密业务设置。[Supabase 备份范围](https://supabase.com/docs/guides/platform/backups)
- **监控**。从外部持续探测主站 `/api/health`。观察重启次数、协作断连、Worker 报错、Supabase 连接数、磁盘和内存。Docker 和 Caddy 已设为开机启动，常驻容器使用 `unless-stopped`。容器变为 `unhealthy` 时需要结合日志处理，状态本身不会触发重启。
- **日志与容量**。用 `df -h`、`sudo docker system df` 和 `sudo docker stats --no-stream` 查容量。按服务器运维策略设置容器日志轮转。清理镜像前保留至少一个已验收版本。

| 现象 | 从哪里查 |
| --- | --- |
| 域名打不开或证书签发失败 | 用 `dig +short A 域名` 和 `dig +short AAAA 域名` 查公网解析，确认防火墙、80/443 端口和 Caddy 日志 |
| 主站返回 502 | 先访问宿主机 `127.0.0.1:3000/api/health`，检查 `web` 是否运行、端口有无冲突、代理端口是否对应 |
| 健康接口返回 503 或迁移失败 | 检查 `migrate` 日志、数据库密码、TLS 证书、数据库角色权限和服务器到数据库的网络 |
| 钱包连得上但签名失败 | 核对 Reown 允许域名、两项 Origin、浏览器当前域名和生产镜像中的公开配置 |
| 能登录但协作连不上 | 检查 WSS 域名与证书、`COLLAB_PUBLIC_URL`、两端 `COLLAB_SECRET`、`APP_ORIGIN` 与 Session/Direct 连接 |
| 照片上传失败 | 检查 Supabase 私有桶、服务端密钥、应用单张照片限制和代理是否返回 413 |
| SEO 或分享图显示旧域名 | 用正确的 `NEXT_PUBLIC_APP_ORIGIN` 构建新 tag 再重建 Web，随后核对线上 HTML 与站点地图 |
| 构建时退出 137 | 查系统 OOM 日志和内存。提高可用内存，或改用 CI 构建并发布镜像 |

```bash
cd /opt/moge
sudo docker compose --env-file .env.production -f compose.production.yaml ps -a
sudo docker compose --env-file .env.production -f compose.production.yaml logs --since=30m --tail=150 web collaboration worker
sudo journalctl -u caddy --since '30 minutes ago' --no-pager
```
