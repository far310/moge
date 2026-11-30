import { z } from "zod";

/** 翻译服务与编辑器共用的正文字符上界，沿用后台可配置范围。 */
export const maxTranslationInput = 100_000;

/** 同一块内的文字片段一起发送，模型可按上下文理解混合样式中的短语。 */
export const translationBlocksSchema = z
  .array(
    z
      .array(
        z.strictObject({
          id: z.number().int().nonnegative(),
          text: z.string().trim().min(1).max(maxTranslationInput),
        }),
      )
      .min(1),
  )
  .min(1)
  .refine((blocks) => {
    let index = 0;
    let size = 0;
    return blocks.every((block) =>
      block.every(({ id, text }) => {
        size += text.length;
        return id === index++ && size <= maxTranslationInput;
      }),
    );
  }, "正文片段编号或字符数无效");

export type TranslationBlocks = z.infer<typeof translationBlocksSchema>;

const translatedFragments = z.array(
  z.strictObject({
    id: z.number().int().nonnegative(),
    text: z
      .string()
      .max(150_000)
      .regex(/^[^\r\n]*$/)
      .trim()
      .min(1),
  }),
);

/** 检查每个源片段都恰好有一条单行译文，并按原编号返回。 */
export function validateTranslation(
  blocks: TranslationBlocks,
  output: unknown,
) {
  const parsed = translatedFragments.safeParse(output);
  const count = blocks.reduce((sum, block) => sum + block.length, 0);
  if (!parsed.success || parsed.data.length !== count) return null;
  const byId = new Map(parsed.data.map(({ id, text }) => [id, text]));
  const ordered = blocks.flatMap((block) =>
    block.map(({ id }) => byId.get(id)),
  );
  return ordered.every((text): text is string => text !== undefined)
    ? ordered
    : null;
}
