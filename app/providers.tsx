"use client";
import { QueryClientProvider } from "@tanstack/react-query";
import { Suspense, useState, type ReactNode } from "react";
import { createQueryClient } from "@/lib/query/client";
import { NoticeProvider } from "@/components/common/feedback/notice-provider";
import { PageTransition } from "@/components/common/navigation/page-transition";
import { LibraryFeedback } from "@/components/business/resume/library-feedback";

/** 组合应用级请求缓存、反馈和路由过渡。 */
export function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(createQueryClient);
  return (
    <QueryClientProvider client={client}>
      <NoticeProvider>
        {children}
        <Suspense fallback={null}>
          <PageTransition />
        </Suspense>
        <LibraryFeedback />
      </NoticeProvider>
    </QueryClientProvider>
  );
}
