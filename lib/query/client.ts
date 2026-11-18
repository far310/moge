import { QueryClient } from "@tanstack/react-query";

/** 为应用根 Provider 创建独立的请求缓存。 */
export function createQueryClient() {
  return new QueryClient({
    defaultOptions: { queries: { staleTime: 300000, retry: 1 } },
  });
}
