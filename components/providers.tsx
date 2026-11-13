"use client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState, useEffect, createContext, useContext } from "react";
import { initialize, useLibrary } from "@/lib/store";
import { CheckCircle2, AlertCircle, X } from "lucide-react";
const NoticeContext = createContext<(message: string) => void>(() => {});
export const useNotice = () => useContext(NoticeContext);
export function Providers({ children }: { children: React.ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: { queries: { staleTime: 300000, retry: 1 } },
      }),
  );
  const [notice, setNotice] = useState("");
  const { error } = useLibrary();
  useEffect(() => initialize(), []);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 4000);
    return () => clearTimeout(timer);
  }, [notice]);
  return (
    <QueryClientProvider client={client}>
      <NoticeContext value={setNotice}>
        {children}
        {error && (
          <div role="alert" className="storage-error">
            <AlertCircle size={18} />
            {error}
          </div>
        )}
        {notice && (
          <div role="status" className="notice">
            <CheckCircle2 size={18} />
            {notice}
            <button aria-label="关闭提示" onClick={() => setNotice("")}>
              <X size={15} />
            </button>
          </div>
        )}
      </NoticeContext>
    </QueryClientProvider>
  );
}
