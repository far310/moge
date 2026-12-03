"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { FoldedPaperLoader } from "../loading/folded-paper-loader";

/** Only public-home journeys use the mask; normal editor navigation stays immediate. */
export function PageTransition() {
  const router = useRouter();
  // 混用 Pages API 时，Next 导航类型允许路由上下文缺省。
  const path = usePathname() ?? "";
  const search = useSearchParams();
  const reduced = useReducedMotion();
  const [cover, setCover] = useState(false);
  const busy = useRef(false);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => {
    setCover(false);
    busy.current = false;
  }, [path, search]);
  useEffect(() => {
    if (reduced) {
      setCover(false);
      busy.current = false;
      return;
    }
    const click = (event: MouseEvent) => {
      const anchor = (event.target as Element)?.closest<HTMLAnchorElement>(
        "a[href]",
      );
      if (
        !anchor ||
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        event.shiftKey ||
        (anchor.target && anchor.target !== "_self") ||
        anchor.hasAttribute("download")
      )
        return;
      const url = new URL(anchor.href, location.href);
      const isWorkspaceDestination =
        url.pathname === "/resumes" || url.pathname.startsWith("/resumes/");
      if (
        url.origin !== location.origin ||
        path.startsWith("/admin") ||
        isWorkspaceDestination ||
        url.pathname === path ||
        (path !== "/" && url.pathname !== "/") ||
        event.detail === 0
      )
        return;
      event.preventDefault();
      if (busy.current) return;
      busy.current = true;
      setCover(true);
      timers.current.push(
        setTimeout(() => {
          router.push(url.pathname + url.search + url.hash);
        }, 260),
      );
      // A failed or interrupted navigation must never leave the screen covered.
      timers.current.push(
        setTimeout(() => {
          setCover(false);
          busy.current = false;
        }, 2400),
      );
    };
    document.addEventListener("click", click, true);
    return () => {
      document.removeEventListener("click", click, true);
      timers.current.forEach(clearTimeout);
      timers.current = [];
    };
  }, [path, reduced, router]);
  return (
    <AnimatePresence>
      {cover && (
        <motion.div
          aria-hidden="true"
          className="b-route-mask"
          initial={{ transform: "translateY(100%)" }}
          animate={{ transform: "translateY(0%)" }}
          exit={{ transform: "translateY(-100%)" }}
          transition={{ duration: 0.26, ease: [0.76, 0, 0.24, 1] }}
        >
          <FoldedPaperLoader compact />
          <span>下一页，新的可能。</span>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
