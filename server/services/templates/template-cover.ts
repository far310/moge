import { and, eq, getTableColumns, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/server/db/index";
import { templateRows } from "@/server/db/schema";
import { hash } from "@/server/security/crypto";

/** 保存由纸面生成的 JPEG，限制请求体占用并排除其他图片格式。 */
export const templateCoverImageSchema = z.base64().max(350_000).refine((image) => {
  const bytes = Buffer.from(image, "base64");
  return bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8 &&
    bytes.at(-2) === 0xff && bytes.at(-1) === 0xd9;
}, "模板封面必须是 JPEG 图片");

/** 目录和后台元数据只返回封面地址，图片正文由独立接口按需读取。 */
export const templateMetadataColumns = {
  ...getTableColumns(templateRows),
  draft: sql<unknown>`${templateRows.draft} - 'coverImage'`.as("draft"),
  published: sql<unknown>`${templateRows.published} - 'coverImage'`.as("published"),
};

/** 用图片摘要区分重新保存生成的封面，使卡片和发布快照使用同一地址。 */
export function templateCoverUrl(id: string, image: string) {
  return coverPath(id, hash(image));
}

/** 读取指定模板当前对外发布的封面，草稿和已撤下的模板不参与查询。 */
export async function getPublishedTemplateCover(id: string, version: string) {
  if (!process.env.DATABASE_URL || !/^[a-z0-9-]{1,60}$/.test(id) || !/^[a-f0-9]{64}$/.test(version)) return null;
  const [row] = await db()
    .select({ image: sql<string | null>`${templateRows.published}->>'coverImage'` })
    .from(templateRows)
    .where(and(
      eq(templateRows.id, id),
      eq(templateRows.active, true),
      sql`${templateRows.published}->>'cover' = ${coverPath(id, version)}`,
    ));
  return row?.image ? Buffer.from(row.image, "base64") : null;
}

/** 生成平台模板封面的同源路径，版本由服务端保存时确定。 */
function coverPath(id: string, version: string) {
  return `/api/templates/${id}/cover?v=${version}`;
}
