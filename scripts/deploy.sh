#!/usr/bin/env bash
# 在已配置 .env.production 的源码目录中构建并部署墨格。传入 --with-postgres 时同时启动同机数据库。
set -euo pipefail

compose=(docker compose --env-file .env.production -f compose.production.yaml)
with_postgres=false

# 仅接受一种部署选项，避免参数拼错时误部署到外部数据库。
case "${1-}" in
  --with-postgres)
    with_postgres=true
    compose+=(-f compose.postgres.yaml)
    shift
    ;;
  -h|--help)
    printf '用法：%s [--with-postgres]\n' "$0"
    exit 0
    ;;
esac
if (( $# > 0 )); then
  printf '用法：%s [--with-postgres]\n' "$0" >&2
  exit 2
fi

# 从任意目录运行时，都以脚本所在仓库为准；构建变量和容器环境使用同一份生产文件。
CDPATH= cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."
if [[ ! -f .env.production || ! -r .env.production ]]; then
  printf '请先在仓库根目录配置可读的 .env.production。\n' >&2
  exit 1
fi
export MOGE_ENV_FILE=.env.production

# 静默校验 Compose 配置，避免把展开后的密钥写入终端或部署日志。
"${compose[@]}" config --quiet
printf '正在构建墨格镜像…\n'
"${compose[@]}" build web

# 只有同机部署需要数据库镜像。已有缓存时复用镜像，避免应用发布时顺带更新数据库镜像。
if [[ $with_postgres == true ]]; then
  "${compose[@]}" pull --policy missing postgres
fi

# Compose 等待数据库就绪和迁移成功后启动应用，脚本继续等到 Web 健康检查通过。
printf '正在迁移数据库并启动服务…\n'
"${compose[@]}" up -d --no-build --pull never --wait --wait-timeout 180 || {
  status=$?
  printf '部署启动失败，请检查上方错误和容器状态。\n' >&2
  "${compose[@]}" ps -a >&2 || true
  exit "$status"
}
"${compose[@]}" ps -a
