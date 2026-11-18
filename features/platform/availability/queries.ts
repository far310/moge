import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/http/platform-client";
import type { Status } from "@/types/business/platform/status";
/** 缓存平台能力查询，供各页面判断是否开放云端功能。 */
export function useStatus() {
  return useQuery({
    queryKey: ["platform-status"],
    queryFn: () => api<Status>("status"),
    staleTime: 300000,
    retry: false,
    retryOnMount: false,
    refetchOnWindowFocus: false,
  });
}
