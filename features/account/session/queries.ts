import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/http/platform-client";
import type { AccountUser } from "@/types/business/account/account";
/** 查询当前会话；嵌套账户组件挂载时不重复发起失败的请求。 */
export function useSession() {
  return useQuery({
    queryKey: ["platform-session"],
    queryFn: () => api<{ user: AccountUser | null }>("auth/session"),
    staleTime: 60000,
    retry: false,
    // 嵌套账户控件挂载时沿用原有请求结果。
    retryOnMount: false,
    refetchOnWindowFocus: false,
  });
}
/** 身份变动后清理私有请求缓存并重取会话。 */
export function usePlatformRefresh() {
  const client = useQueryClient();
  return async () => {
    await client.cancelQueries();
    client.removeQueries({
      predicate: (q) => String(q.queryKey[0]).startsWith("private-"),
    });
    await client.invalidateQueries({ queryKey: ["platform-session"] });
  };
}
