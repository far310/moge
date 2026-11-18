"use client";
import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { CheckCircle2, X } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
const NoticeContext = createContext<(message: string) => void>(() => {});
/** 返回显示短时提示的函数。 */
export const useNotice = () => useContext(NoticeContext);

/** 统一管理通知的关闭、超时与减少动态效果。 */
export function NoticeProvider({ children }: { children: ReactNode }) {
  const [notice, setNotice] = useState("");
  const reducedMotion = useReducedMotion();
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 4000);
    return () => clearTimeout(timer);
  }, [notice]);
  return (
    <NoticeContext value={setNotice}>
      {children}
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
  );
}
