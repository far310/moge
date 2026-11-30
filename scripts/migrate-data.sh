#!/usr/bin/env bash
# 在 Docker PostgreSQL 实例之间迁移墨格数据，保留应用 schema 和 Drizzle 迁移历史。
set -euo pipefail

# 显示必填的归档路径与导出源容器。导入固定使用仓库的生产 PostgreSQL 服务。
usage() {
  printf '用法：%s export <归档路径> <源 PostgreSQL 容器>\n' "$0"
  printf '      %s import <归档路径>\n' "$0"
}

# 从指定容器读取一致性快照；归档仅在导出成功后可见，且不会覆盖已有文件。
export_data() (
  local archive=$1 container=$2 temporary
  umask 077
  if [[ -e $archive || -L $archive ]]; then
    printf '归档路径已经存在：%s\n' "$archive" >&2
    return 1
  fi
  temporary=$(mktemp "${archive}.partial.XXXXXX")
  trap 'rm -f -- "$temporary"' EXIT

  # 同时保留 Drizzle 的迁移记录，以便部署时仅应用尚未执行的迁移。
  docker exec "$container" pg_dump --no-password --username=moge --dbname=moge \
    --format=custom --strict-names --schema=moge --schema=drizzle > "$temporary"
  ln -n -- "$temporary" "$archive"
  printf '已导出：%s\n' "$archive"
)

# 启动生产数据库服务并恢复归档。目标存在墨格 schema 时退出；恢复过程在一个事务中执行。
import_data() {
  local archive=$1 target_state
  local compose=(docker compose --env-file .env.production -f compose.production.yaml -f compose.postgres.yaml)
  if [[ ! -f $archive || ! -s $archive || ! -r $archive ]]; then
    printf '找不到可读的迁移归档：%s\n' "$archive" >&2
    return 1
  fi

  # 仅启动数据库，避免部署入口先执行初始化迁移。保留已有容器以便安全检查目标。
  "${compose[@]}" up -d --no-recreate --wait --wait-timeout 90 postgres
  target_state=$("${compose[@]}" exec -T postgres psql -X --no-password --username=moge --dbname=moge \
    -At -v ON_ERROR_STOP=1 -c "SELECT count(*) FROM pg_namespace WHERE nspname IN ('moge', 'drizzle');")
  if [[ $target_state != 0 ]]; then
    printf '目标库已存在墨格或 Drizzle schema，停止导入。请使用尚未执行应用迁移的数据库。\n' >&2
    return 1
  fi

  # 导出端已限定 schema。完整恢复该归档，以保留 CREATE SCHEMA 和表之间的依赖。
  # 对象归目标用户所有，恢复失败时整体回滚。
  "${compose[@]}" exec -T postgres pg_restore --no-password --username=moge --dbname=moge \
    --no-owner --no-privileges --single-transaction < "$archive"
  printf '数据导入完成。可以执行 ./scripts/deploy.sh --with-postgres 启动应用。\n'
}

# 以调用时的目录解析归档路径；生产 Compose 从脚本所在仓库读取配置。
case "${1-}" in
  export)
    [[ $# == 3 && -n $2 && -n $3 ]] || { usage >&2; exit 2; }
    export_data "$2" "$3"
    ;;
  import)
    [[ $# == 2 && -n $2 ]] || { usage >&2; exit 2; }
    archive=$2
    [[ $archive == /* ]] || archive="$PWD/$archive"
    CDPATH= cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."
    import_data "$archive"
    ;;
  -h|--help)
    usage
    ;;
  *)
    usage >&2
    exit 2
    ;;
esac
