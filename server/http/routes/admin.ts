import { adminList } from "@/server/services/admin/admin-lists";
import { templateCoverImageSchema, templateMetadataColumns } from "@/server/services/templates/template-cover";
import { z } from "zod";
import { and, eq, desc, gte, lte, sql } from "drizzle-orm";
import { db, lock } from "@/server/db";
import {
  users,
  versions,
  orders,
  themeRows,
  templateRows,
  audit,
  eventTotals,
  aiJobs,
} from "@/server/db/schema";
import { body } from "@/server/http/body";
import { requireThat } from "@/server/http/problem";
import { hash } from "@/server/security/crypto";
import { mustAdmin } from "@/server/auth/permissions";
import { offsetOverviewDay, overviewMaxDays, type AdminStats } from "@/features/admin/overview/model";
import { shanghaiDay } from "@/utils/shanghai-day";
import {
  readPaymentTokenDecimals,
  log,
  systemConfig,
  saveConfigSection,
} from "@/server/services/settings/config";
import { verifyOrder, publicOrder } from "@/server/services/account/payments";
import { saveTheme, publishTheme } from "@/server/services/templates/themes";
import {
  getAdminTemplate,
  saveTemplate,
  publishTemplate,
} from "@/server/services/templates/templates";
import {
  getSystemDictionary,
  getSystemDictionaryTree,
  createSystemDictionaryGroup,
  saveSystemDictionaryNode,
  reorderSystemDictionaryNodes,
  getTemplateDictionary,
  updateSystemDictionary,
  updateTemplateDictionary,
} from "@/server/services/templates/template-dictionary";
import { json, uuid, type PlatformRequest } from "../platform-request";

/** 在校验后台权限后分发管理请求。 未命中时交给后续路由处理。 */
export async function adminRoute({
  request,
  path,
  route,
  method,
  url,
}: PlatformRequest): Promise<Response | undefined> {
  if (path[0] === "admin") {
    const admin = await mustAdmin(request);
    if (route === "admin/config" && method === "GET")
      return json(await systemConfig());
    if (route === "admin/payment/token-decimals" && method === "GET") {
      // 只接收链 ID 和合约地址，服务端自行选择公共 RPC。
      const { chainId, token } = z
        .object({
          chainId: z.coerce.number().int().positive(),
          token: z.string().regex(/^0x[\da-fA-F]{40}$/),
        })
        .parse({
          chainId: url.searchParams.get("chainId"),
          token: url.searchParams.get("token"),
        });
      return json(await readPaymentTokenDecimals(chainId, token.toLowerCase() as `0x${string}`));
    }
    if (route === "admin/config" && method === "PATCH") {
      const b = z
        .object({
          section: z.enum(["ai", "billing"]),
          config: z.unknown(),
          expectedRevision: z.uuid().nullable(),
        })
        .parse(await body(request));
      // 仅保存所编辑的分区，返回本次已生效的配置。
      return json(await saveConfigSection(b.section, b.config, b.expectedRevision, admin.wallet));
    }
    if (
      method === "GET" &&
      path.length === 2 &&
      ["users", "orders", "audit", "templates", "themes"].includes(path[1]) &&
      url.searchParams.has("page")
    )
      return json(await adminList(path[1], url.searchParams));
    // 通用字典供模板、状态和后续业务复用，沿用后台登录和审计链路。
    if (route === "admin/dictionary" && method === "GET")
      return json(await getSystemDictionary());
    if (route === "admin/dictionary/tree" && method === "GET")
      return json(await getSystemDictionaryTree());
    if (route === "admin/dictionary/tree" && method === "POST") {
      const input = await body(request);
      if (input && typeof input === "object" && "ids" in input) {
        await reorderSystemDictionaryNodes(input, admin.wallet);
        return json({ ok: true });
      }
      if (input && typeof input === "object" && "parentId" in input) {
        await saveSystemDictionaryNode(input, admin.wallet);
        return json({ ok: true });
      }
      await createSystemDictionaryGroup(input, admin.wallet);
      return json({ ok: true }, 201);
    }
    if (route === "admin/dictionary" && method === "POST") {
      await updateSystemDictionary(await body(request), admin.wallet);
      return json({ ok: true });
    }
    // 旧模板字典接口保留，第三方后台扩展无需跟随本次迁移同时切换。
    if (route === "admin/template-dictionary" && method === "GET")
      return json(await getTemplateDictionary());
    if (route === "admin/template-dictionary" && method === "POST") {
      await updateTemplateDictionary(await body(request), admin.wallet);
      return json({ ok: true });
    }
    // 新编辑页只读模板详情，旧主题接口仍兼容现有调用者。
    if (method === "GET" && path.length === 3 && path[1] === "templates")
      return json(await getAdminTemplate(path[2]));
    if (method === "GET" && path.length === 3 && path[1] === "themes") {
      const [row] = await db()
        .select()
        .from(themeRows)
        .where(eq(themeRows.id, path[2]));
      requireThat(row, 404, "内容不存在");
      return json(row);
    }
    if (route === "admin/themes" && method === "GET")
      return json(
        await db().select().from(themeRows).orderBy(themeRows.position),
      );
    if (route === "admin/themes" && method === "POST") {
      const b = z
        .object({ theme: z.unknown(), position: z.number().int().min(0) })
        .parse(await body(request));
      await saveTheme(b.theme, b.position, admin.wallet);
      return json({ ok: true });
    }
    if (path[1] === "themes" && path[2] && method === "POST") {
      const b = z.object({ active: z.boolean() }).parse(await body(request));
      await publishTheme(path[2], b.active, admin.wallet);
      return json({ ok: true });
    }
    if (route === "admin/templates" && method === "GET")
      return json(
        await db().select(templateMetadataColumns).from(templateRows).orderBy(templateRows.position),
      );
    if (route === "admin/templates" && method === "POST") {
      // 封面与内容在同一次请求保存，也可一并发布。
      const b = z
        .object({
          template: z.unknown(),
          position: z.number().int().min(0).optional(),
          publish: z.boolean().optional(),
          coverImage: templateCoverImageSchema.optional(),
        })
        // 留出封面编码空间，正文及内嵌图片继续受模板字段的现有上限约束。
        .parse(await body(request, 2_350_000));
      return json(await saveTemplate(b.template, b.position, admin.wallet, b.publish, b.coverImage));
    }
    if (path[1] === "templates" && path[2] && method === "POST") {
      const b = z.object({ active: z.boolean() }).parse(await body(request));
      await publishTemplate(path[2], b.active, admin.wallet);
      return json({ ok: true });
    }
    if (route === "admin/users" && method === "GET")
      return json(
        await db()
          .select()
          .from(users)
          .orderBy(desc(users.createdAt))
          .limit(500),
      );
    if (path[1] === "users" && path[2] && method === "PATCH") {
      const b = z
        .object({ vip: z.boolean(), reason: z.string().min(3).max(500) })
        .parse(await body(request));
      const id = uuid.parse(path[2]);
      await db().transaction(async (tx) => {
        await lock(tx, "user:" + id);
        const [target] = await tx
          .update(users)
          .set({ vip: b.vip })
          .where(eq(users.id, id))
          .returning();
        requireThat(target, 404, "用户不存在");
        await tx.insert(audit).values({
          actor: admin.wallet,
          action: "vip.manual",
          target: id,
          detail: b,
        });
      });
      return json({ ok: true });
    }
    if (route === "admin/orders" && method === "GET")
      return json(
        (
          await db()
            .select()
            .from(orders)
            .orderBy(desc(orders.createdAt))
            .limit(500)
        ).map(publicOrder),
      );
    if (path[1] === "orders" && path[2] && method === "POST") {
      const b = z.object({ hash: z.string() }).parse(await body(request));
      const id = uuid.parse(path[2]);
      const result = await verifyOrder(admin, id, b.hash, true);
      await log(admin.wallet, "order.recheck", id);
      return json(publicOrder(result));
    }
    if (path[1] === "orders" && path[2] && method === "DELETE") {
      const id = uuid.parse(path[2]);
      const [o] = await db().select().from(orders).where(eq(orders.id, id));
      requireThat(o, 404, "订单不存在");
      await db().transaction(async (tx) => {
        await lock(tx, "user:" + o.userId);
        const [result] = await tx
          .update(orders)
          .set({ status: "cancelled" })
          .where(and(eq(orders.id, id), eq(orders.status, "pending")))
          .returning();
        requireThat(result, 409, "仅可取消待支付订单");
        await tx.insert(audit).values({
          actor: admin.wallet,
          action: "order.cancel",
          target: id,
        });
      });
      return json({ ok: true });
    }
    if (route === "admin/audit" && method === "GET")
      return json(
        await db()
          .select()
          .from(audit)
          .orderBy(desc(audit.createdAt))
          .limit(200),
      );
    if (route === "admin/stats" && method === "GET") {
      // 趋势按事件原有的上海日历日口径聚合，累计指标不受时间范围影响。
      const today = shanghaiDay();
      const firstDay = offsetOverviewDay(today, 1 - overviewMaxDays);
      const [account] = await db()
        .select({
          users: sql<number>`count(*)::int`,
          vip: sql<number>`count(*) filter (where ${users.vip})::int`,
        })
        .from(users);
      const orderStats = await db()
        .select({ status: orders.status, count: sql<number>`count(*)::int` })
        .from(orders)
        .groupBy(orders.status);
      const [traffic] = await db()
        .select({
          views: sql<number>`coalesce(sum(${eventTotals.views}),0)::int`,
          downloads: sql<number>`coalesce(sum(${eventTotals.downloads}),0)::int`,
          visitors: sql<number>`coalesce(sum(${eventTotals.visitors}),0)::int`,
        })
        .from(eventTotals);
      const [templateCount] = await db()
        .select({
          total: sql<number>`count(*)::int`,
          active: sql<number>`count(*) filter (where ${templateRows.active})::int`,
        })
        .from(templateRows);
      const trafficDays = await db()
        .select({
          day: eventTotals.day,
          views: sql<number>`sum(${eventTotals.views})::int`,
          downloads: sql<number>`sum(${eventTotals.downloads})::int`,
        })
        .from(eventTotals)
        .where(and(gte(eventTotals.day, firstDay), lte(eventTotals.day, today)))
        .groupBy(eventTotals.day);
      const ai = await db()
        .select({
          day: aiJobs.day,
          calls: sql<number>`count(*)::int`,
          tokens: sql<number>`sum(${aiJobs.tokens})::int`,
          cost: sql<string>`sum(${aiJobs.cost}::numeric)::text`,
        })
        .from(aiJobs)
        .groupBy(aiJobs.day)
        .orderBy(desc(aiJobs.day))
        .limit(overviewMaxDays);
      const stats: AdminStats = {
        today,
        account,
        orders: orderStats,
        traffic,
        templates: templateCount,
        trafficDays,
        ai,
      };
      return json(stats);
    }
  }
}
