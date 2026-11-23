import { and, asc, desc, eq, ilike, or, sql, type SQL } from "drizzle-orm";
import { db } from "@/server/db/index";
import { users, orders, audit, templateRows, themeRows } from "@/server/db/schema";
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
      q ? ilike(users.wallet, `%${q}%`) : undefined,
      filter === "vip"
        ? eq(users.vip, true)
        : filter === "free"
          ? eq(users.vip, false)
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
  const byTier = kind === "templates" && ["premium", "free"].includes(filter);
  where = and(
    q ? sql`${table.draft}->>'name' ilike ${`%${q}%`}` : undefined,
    filter === "active"
      ? eq(table.active, true)
      : filter === "inactive"
        ? eq(table.active, false)
        : byTier
          ? sql`coalesce((${table.draft}->>'premium')::boolean,false) = ${filter === "premium"}`
          : kind === "themes" && filter !== "all"
            ? sql`${table.draft}->>'style' = ${filter}`
            : undefined,
  );
  const [count] = await db()
    .select({ total: sql<number>`count(*)::int` })
    .from(table)
    .where(where);
  const rows = await db()
    .select()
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
  return { rows, total: count.total, page, size };
}
