#!/usr/bin/env bash
# 在服务器导入可信的 Web 发布包，或切回已解包的版本，只重建 Web 容器。
set -euo pipefail

compose=(docker compose --env-file .env.production -f compose.production.yaml)
if [[ ${1-} == --with-postgres ]]; then
  compose+=(-f compose.postgres.yaml)
  shift
fi
compose+=(-f compose.web-release.yaml)
if [[ $# != 1 ]]; then
  printf '用法：%s [--with-postgres] <发布包路径或已解包版本目录>\n' "$0" >&2
  exit 2
fi

# 先按调用目录解析上传文件，再进入脚本所在的部署目录。
release_input=$1
if [[ $release_input != /* ]]; then
  release_input="$PWD/$release_input"
fi
CDPATH= cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."
export MOGE_ENV_FILE=.env.production
if [[ ! -s .env.production || ! -r .env.production ]]; then
  printf '请在部署目录配置非空且可读的 .env.production。\n' >&2
  exit 1
fi

# 解包完成后再创建容器，避免覆盖运行中的版本。保留目录供下次回退。
if [[ -f $release_input ]]; then
  mkdir -p work/web-releases
  export MOGE_WEB_RELEASE_DIR
  MOGE_WEB_RELEASE_DIR=$(mktemp -d "$PWD/work/web-releases/$(basename "$release_input" .tar.gz).XXXXXX")
  if ! tar -xzf "$release_input" -C "$MOGE_WEB_RELEASE_DIR"; then
    rm -rf -- "$MOGE_WEB_RELEASE_DIR"
    exit 1
  fi
  chmod 755 "$MOGE_WEB_RELEASE_DIR"
else
  export MOGE_WEB_RELEASE_DIR="$release_input"
fi
if [[ ! -f "$MOGE_WEB_RELEASE_DIR/server.js" ||
      ! -f "$MOGE_WEB_RELEASE_DIR/.next/BUILD_ID" ||
      ! -d "$MOGE_WEB_RELEASE_DIR/.next/static" ||
      ! -d "$MOGE_WEB_RELEASE_DIR/public" ]]; then
  printf 'Web 产物不完整：%s\n' "$MOGE_WEB_RELEASE_DIR" >&2
  exit 1
fi

# 先创建挂载点，容器启动后将可写缓存挂载到只读产物目录内。
mkdir -p "$MOGE_WEB_RELEASE_DIR/.next/cache"

# 复用当前服务的运行时镜像和健康检查。已部署的数据库、协作与 Worker 继续运行。
printf 'Web 发布目录：%s\n' "$MOGE_WEB_RELEASE_DIR"
"${compose[@]}" config --quiet
"${compose[@]}" up -d --no-deps --no-build --pull never --force-recreate --wait --wait-timeout 90 web
