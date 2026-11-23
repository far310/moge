import { z } from "zod";
import { eq, asc } from "drizzle-orm";
import { db } from "@/server/db/index";
import { themeRows } from "@/server/db/schema";
import { themes } from "@/features/resume/config/themes";
import { log } from "../settings/config";
import { requireThat } from "@/server/http/problem";
export const themeSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]{1,60}$/),
  name: z.string().min(1).max(80),
  subtitle: z.string().max(300),
  color: z.string().regex(/^#[0-9a-f]{6}$/i),
  style: z.enum(["classic", "minimal", "line", "serif", "bold", "columns"]),
  css: z.string().max(12000).default(""),
});
export async function publishedThemes() {
  if (!process.env.DATABASE_URL) return themes.map((t) => ({ ...t, css: "" }));
  return (
    await db()
      .select()
      .from(themeRows)
      .where(eq(themeRows.active, true))
      .orderBy(asc(themeRows.position))
  )
    .filter((t) => t.published)
    .map((t) => themeSchema.parse(t.published));
}
export async function seedThemes() {
  for (const [i, t] of themes.entries())
    await db()
      .insert(themeRows)
      .values({
        id: t.id,
        draft: { ...t, css: "" },
        published: { ...t, css: "" },
        active: true,
        position: i,
      })
      .onConflictDoNothing();
}
export async function saveTheme(
  value: unknown,
  position: number,
  wallet: string,
) {
  const t = themeSchema.parse(value);
  await db()
    .insert(themeRows)
    .values({ id: t.id, draft: t, position })
    .onConflictDoUpdate({
      target: themeRows.id,
      set: { draft: t, position, updatedAt: new Date() },
    });
  await log(wallet, "theme.draft", t.id);
}
/** 更新版式模板的发布状态，保留历史审计动作标识。 */
export async function publishTheme(
  id: string,
  active: boolean,
  wallet: string,
) {
  const [t] = await db().select().from(themeRows).where(eq(themeRows.id, id));
  requireThat(t, 404, "版式模板不存在");
  await db()
    .update(themeRows)
    .set({
      published: themeSchema.parse(t.draft),
      active,
      updatedAt: new Date(),
    })
    .where(eq(themeRows.id, id));
  await log(wallet, active ? "theme.publish" : "theme.unpublish", id);
}
