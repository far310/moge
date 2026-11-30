import { and, asc, desc, eq, ilike, or, sql, type SQL } from "drizzle-orm";
import { db } from "@/server/db/index";
import {
  users,
  orders,
  audit,
  templateRows,
  themeRows,
} from "@/server/db/schema";
import { templateMetadataColumns } from "../templates/template-cover";
import { publicOrder } from "../account/payments";
import { requireThat } from "@/server/http/problem";

/** 按资源查询后台列表，旧接口默认保留原有的数据范围。 */
export async function adminList(kind: string, params: URLSearchParams) {
  const page = Math.max(
    1,
    Math.min(1000000, Math.floor(Number(params.get("page"))) || 1),
  );
  const requestedSize = Number(params.get("size"));
  const size = [15, 30, 50].includes(requestedSize) ? requestedSize : 15;
  function ordering(
    fields: Record<string, SQL>,
    fallback: string,
    defaultAsc = false,
  ) {
    const key = params.get("sort") || "";
    const selected = fields[Object.hasOwn(fields, key) ? key : fallback];
    const ascending =
      params.get("direction") === "asc" ||
      (params.get("direction") !== "desc" && defaultAsc);
    return ascending ? asc(selected) : desc(selected);
  }
  const q = (params.get("q") || "").slice(0, 200);
  const filter = params.get("filter") || "all";
  let where: SQL | undefined;
  if (kind === "users") {
    where = and(
      // 昵称和钱包均按包含关系检索，筛选和分页共用同一查询条件。
      q
        ? or(ilike(users.wallet, `%${q}%`), ilike(users.nickname, `%${q}%`))
        : undefined,
      filter === "vip"
        ? eq(users.vip, true)
        : filter === "free"
          ? eq(users.vip, false)
          : filter === "restricted"
            ? or(
                eq(users.acquisitionPaused, true),
                eq(users.submissionPaused, true),
              )
            : undefined,
    );
    const [count] = await db()
      .select({ total: sql<number>`count(*)::int` })
      .from(users)
      .where(where);
    const rows = await db()
      .select()
      .from(users)
      .where(where)
      .orderBy(
        ordering(
          {
            wallet: sql`${users.wallet}`,
            createdAt: sql`${users.createdAt}`,
            vip: sql`${users.vip}`,
          },
          "createdAt",
        ),
        desc(users.id),
      )
      .limit(size)
      .offset((page - 1) * size);
    return { rows, total: count.total, page, size };
  }
  if (kind === "orders") {
    where = and(
      q
        ? or(
            ilike(orders.wallet, `%${q}%`),
            sql`${orders.id}::text ilike ${`%${q}%`}`,
          )
        : undefined,
      filter === "all"
        ? undefined
        : eq(orders.status, filter as typeof orders.$inferSelect.status),
    );
    const [count] = await db()
      .select({ total: sql<number>`count(*)::int` })
      .from(orders)
      .where(where);
    const rows = await db()
      .select()
      .from(orders)
      .where(where)
      .orderBy(
        ordering(
          {
            id: sql`${orders.id}`,
            amount: sql`(${orders.payment}->>'amount')::numeric`,
            status: sql`${orders.status}`,
            createdAt: sql`${orders.createdAt}`,
          },
          "createdAt",
        ),
        desc(orders.id),
      )
      .limit(size)
      .offset((page - 1) * size);
    return { rows: rows.map(publicOrder), total: count.total, page, size };
  }
  if (kind === "audit") {
    where = and(
      q
        ? or(
            ilike(audit.target, `%${q}%`),
            ilike(audit.actor, `%${q}%`),
            ilike(audit.action, `%${q}%`),
          )
        : undefined,
      filter === "all"
        ? undefined
        : filter === "template"
          ? or(ilike(audit.action, "template.%"), ilike(audit.action, "theme.%"))
          : ilike(audit.action, filter + ".%"),
    );
    const [count] = await db()
      .select({ total: sql<number>`count(*)::int` })
      .from(audit)
      .where(where);
    const rows = await db()
      .select()
      .from(audit)
      .where(where)
      .orderBy(
        ordering(
          {
            createdAt: sql`${audit.createdAt}`,
            action: sql`${audit.action}`,
            actor: sql`${audit.actor}`,
            target: sql`${audit.target}`,
          },
          "createdAt",
        ),
        desc(audit.id),
      )
      .limit(size)
      .offset((page - 1) * size);
    return { rows, total: count.total, page, size };
  }
  requireThat(kind === "templates" || kind === "themes", 404, "列表不存在");
  // 模板列表只查询包含简历内容和外观设置的模板记录。
  const table = kind === "templates" ? templateRows : themeRows;
  // 旧链接用 filter 筛选权益，新链接可同时筛选发布状态和权益。
  const tier = params.get("tier") ?? filter;
  const byTier = kind === "templates" && ["premium", "free"].includes(tier);
  where = and(
    q
      ? or(
          sql`${table.draft}->>'name' ilike ${`%${q}%`}`,
          kind === "templates" ? ilike(table.id, `%${q}%`) : undefined,
        )
      : undefined,
    filter === "active"
      ? eq(table.active, true)
      : filter === "inactive"
        ? eq(table.active, false)
        : kind === "themes" && filter !== "all"
          ? sql`${table.draft}->>'style' = ${filter}`
          : undefined,
    byTier
      ? sql`coalesce((${table.draft}->>'premium')::boolean,false) = ${tier === "premium"}`
      : undefined,
  );
  // 一次聚合返回模板概况和筛选结果数，统计卡不随分页或筛选波动。
  const [count] =
    kind === "templates"
      ? await db()
          .select({
            total: sql<number>`(count(*) filter (where ${where ?? sql`true`}))::int`,
            summary: {
              all: sql<number>`count(*)::int`,
              active: sql<number>`(count(*) filter (where ${templateRows.active}))::int`,
              inactive: sql<number>`(count(*) filter (where not ${templateRows.active}))::int`,
            },
          })
          .from(templateRows)
      : await db()
          .select({ total: sql<number>`count(*)::int` })
          .from(table)
          .where(where);
  // 后台列表可直接使用元数据中的封面地址，无需传输每个版本的 JPEG。
  const rows = await (
    kind === "templates" ? db().select(templateMetadataColumns) : db().select()
  )
    .from(table)
    .where(where)
    .orderBy(
      ordering(
        {
          name: sql`${table.draft}->>'name'`,
          active: sql`${table.active}`,
          position: sql`${table.position}`,
        },
        "position",
        true,
      ),
      table.id,
    )
    .limit(size)
    .offset((page - 1) * size);
  return {
    rows,
    total: count.total,
    page,
    size,
    ...("summary" in count && { summary: count.summary }),
  };
}
