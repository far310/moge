import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { Resume } from "./model";
export class ApiError extends Error {
  constructor(
    message: string,
    public code: string,
    public status: number,
  ) {
    super(message);
  }
}
export async function api<T = unknown>(
  path: string,
  method = "GET",
  value?: unknown,
): Promise<T> {
  const response = await fetch("/api/platform/" + path, {
    method,
    credentials: "same-origin",
    cache: "no-store",
    headers:
      value instanceof FormData
        ? undefined
        : value === undefined
          ? undefined
          : { "Content-Type": "application/json" },
    body:
      value instanceof FormData
        ? value
        : value === undefined
          ? undefined
          : JSON.stringify(value),
  });
  const data = await response.json();
  if (!response.ok)
    throw new ApiError(
      data.message || "请求失败",
      data.code || "FAILED",
      response.status,
    );
  return data as T;
}
export type AccountUser = {
  id: string;
  wallet: string;
  vip: boolean;
  admin: boolean;
  credits: number;
  creditGranted: boolean;
  nickname: string;
  acquisitionPaused: boolean;
  submissionPaused: boolean;
  restrictionReason: string;
};
export type RouteInfo = {
  enabled: boolean;
  name: string;
  inputLimit: number;
  revision: string;
};
export type PublicConfig = {
  credits: { initialGrant: number; maxTemplatePrice: number };
  payment: {
    enabled: boolean;
    chainId: number;
    name: string;
    token: string;
    symbol: string;
    decimals: number;
    amount: string;
    recipient: string;
    confirmations: number;
  };
  quotas: {
    freeCount: number;
    vipCount: number;
    freeMB: number;
    vipMB: number;
    freeAI: number;
    vipAI: number;
  };
  ai: Record<"diagnose" | "polish" | "translate", RouteInfo>;
};
export type Status = {
  database: boolean;
  wallet: boolean;
  collaboration: boolean;
  storage: boolean;
  config: PublicConfig;
};
export function useSession() {
  return useQuery({
    queryKey: ["platform-session"],
    queryFn: () => api<{ user: AccountUser | null }>("auth/session"),
    staleTime: 60000,
    retry: false,
    // Nested account controls mount after errors; keep them from restarting the query.
    retryOnMount: false,
    refetchOnWindowFocus: false,
  });
}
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
