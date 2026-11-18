export const translationLanguages = [
  "英语",
  "简体中文",
  "日语",
  "韩语",
  "德语",
  "法语",
] as const;

export type TranslationLanguage = (typeof translationLanguages)[number];
