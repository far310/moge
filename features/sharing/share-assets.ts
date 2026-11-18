import type { Resume } from "@/types/business/resume/model";
/** 为公开快照引用的私有素材添加分享凭据；无凭据时返回原简历。 */
export function sharedResume(r: Resume, share?: string): Resume {
  if (!share) return r;
  const add = (s: string) =>
    s.replace(
      /\/api\/platform\/assets\/([a-f0-9-]+)(?:\?[^)\s"]*)?/g,
      (_, id) =>
        "/api/platform/assets/" + id + "?share=" + encodeURIComponent(share),
    );
  return {
    ...r,
    markdown: add(r.markdown),
    appearance: { ...r.appearance, photo: add(r.appearance.photo) },
  };
}
