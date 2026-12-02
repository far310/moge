#!/usr/bin/env bash
# 构建对应部署架构的 Next.js standalone 包。参数为发布版本和可选的 Linux 平台。
set -euo pipefail

release=${1-}
platform=${2-linux/amd64}
if [[ ! $release =~ ^[a-zA-Z0-9][a-zA-Z0-9._-]*$ || $# -gt 2 ]]; then
  printf '用法：%s <发布版本> [linux/amd64|linux/arm64]\n' "$0" >&2
  exit 2
fi
case "$platform" in
  linux/amd64|linux/arm64) ;;
  *) printf '不支持的构建平台：%s\n' "$platform" >&2; exit 2 ;;
esac

CDPATH= cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."
mkdir -p work/web-packages
archive="work/web-packages/moge-web-$release-${platform//\//-}.tar.gz"
if [[ -e "$archive" ]]; then
  printf '发布包已存在：%s\n' "$archive" >&2
  exit 1
fi
temporary=$(mktemp "$archive.XXXXXX")
trap 'rm -f -- "$temporary"' EXIT

# 复用 Compose 对生产环境的解析，只从配置读取镜像来源和公开构建参数。
build_args=$(docker compose --env-file .env.production -f compose.production.yaml config --format json |
  node -e '
    const { readFileSync } = require("node:fs");
    const { services } = JSON.parse(readFileSync(0, "utf8"));
    const args = services.web.build.args;
    for (const key of ["NODE_IMAGE", "NEXT_PUBLIC_APP_ORIGIN", "NEXT_PUBLIC_REOWN_PROJECT_ID"]) {
      console.log(args[key] ?? "");
    }
  ')
{
  IFS= read -r node_image
  IFS= read -r app_origin
  IFS= read -r reown_project_id || true
} <<< "$build_args"

# BuildKit 直接输出目录归档，本机无需保存或导出应用镜像。
docker buildx build --platform "$platform" --target web-package \
  --build-arg "NODE_IMAGE=$node_image" \
  --build-arg "NEXT_PUBLIC_APP_ORIGIN=$app_origin" \
  --build-arg "NEXT_PUBLIC_REOWN_PROJECT_ID=$reown_project_id" \
  --output type=tar,dest=- . | gzip -1 > "$temporary"
mv -- "$temporary" "$archive"
printf '%s/%s\n' "$PWD" "$archive"
