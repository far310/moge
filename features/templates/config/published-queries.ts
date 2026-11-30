"use client";
import { useQuery } from "@tanstack/react-query";
import type { ResumeTemplate } from "@/types/business/templates/catalog";

/** 模板中心、创建弹窗和编辑器共用平台发布目录及缓存。 */
export function usePublishedTemplates() {
  return useQuery<ResumeTemplate[]>({
    queryKey: ["templates"],
    queryFn: async () => {
      const response = await fetch("/api/templates");
      if (!response.ok) throw Error("模板加载失败");
      return response.json();
    },
  });
}
