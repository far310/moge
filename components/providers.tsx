"use client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  useState,
  useEffect,
  createContext,
  useContext,
  Suspense,
} from "react";
import { initialize, useLibrary } from "@/lib/store";
import { CheckCircle2, AlertCircle, X } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { PageTransition } from "./brand/page-transition";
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
  const reducedMotion = useReducedMotion();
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
        <Suspense fallback={null}>
          <PageTransition />
        </Suspense>
        {error && (
          <div role="alert" className="storage-error">
            <AlertCircle size={18} />
            {error}
          </div>
        )}
        <AnimatePresence>
          {notice && (
            <motion.div
              role="status"
              className="notice"
              style={{ x: "-50%" }}
              initial={reducedMotion ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: reducedMotion ? 0 : 4 }}
              transition={{
                duration: reducedMotion ? 0 : 0.18,
                ease: [0.22, 1, 0.36, 1],
              }}
            >
              <CheckCircle2 size={18} />
              {notice}
              <button aria-label="关闭提示" onClick={() => setNotice("")}>
                <X size={15} />
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </NoticeContext>
    </QueryClientProvider>
  );
}
