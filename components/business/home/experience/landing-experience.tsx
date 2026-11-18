"use client";

import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import Lenis from "lenis";
import { FoldedPaperLoader } from "@/components/common/loading/folded-paper-loader";

const key = "moge:brand-entry:v1";
const ReplayContext = createContext<() => void>(() => {});
export function ReplayIntro() {
  const replay = useContext(ReplayContext);
  return (
    <button className="b-replay-intro" onClick={replay}>
      重播开场 <span aria-hidden="true">↻</span>
    </button>
  );
}
export function LandingExperience({ children }: { children: ReactNode }) {
  const reduced = useReducedMotion();
  const [splash, setSplash] = useState(false);
  const [ready, setReady] = useState<boolean | null>(null);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let seen = false;
    try {
      seen = sessionStorage.getItem(key) === "seen";
    } catch {}
    if (
      seen ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
      window.location.hash ||
      window.scrollY > 0
    ) {
      setSplash(false);
      setReady(true);
      return;
    }
    setReady(false);
    setSplash(true);
  }, []);
  useEffect(() => {
    if (!splash) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [splash]);
  useEffect(() => {
    if (!ready) return;
    try {
      sessionStorage.setItem(key, "seen");
    } catch {}
  }, [ready]);
  useEffect(() => {
    const media = window.matchMedia(
      "(min-width: 901px) and (pointer: fine) and (prefers-reduced-motion: no-preference)",
    );
    let lenis: Lenis | undefined;
    const sync = () => {
      lenis?.destroy();
      lenis = undefined;
      if (media.matches && ready)
        lenis = new Lenis({
          autoRaf: true,
          lerp: 0.14,
          anchors: { offset: -24 },
          syncTouch: false,
          prevent: (node) =>
            !!node.closest("textarea, [role='dialog'], [data-lenis-prevent]"),
        });
    };
    sync();
    media.addEventListener("change", sync);
    return () => {
      media.removeEventListener("change", sync);
      lenis?.destroy();
    };
  }, [ready]);
  useEffect(() => {
    if (reduced && splash) {
      setSplash(false);
      setReady(true);
    }
  }, [reduced, splash]);
  const skip = () => {
    setSplash(false);
    setReady(true);
    requestAnimationFrame(() =>
      root.current
        ?.querySelector<HTMLAnchorElement>(".b-hero-actions a")
        ?.focus({ preventScroll: true }),
    );
  };
  const replay = () => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    window.scrollTo({ top: 0, behavior: "instant" });
    setReady(false);
    setSplash(true);
  };
  useEffect(() => {
    if (!splash) return;
    let cancelled = false;
    let minimum: ReturnType<typeof setTimeout>;
    const finish = () => {
      if (cancelled) return;
      setSplash(false);
      setReady(true);
    };
    const mark = root.current?.querySelector<HTMLImageElement>(".brand img");
    const assets = [document.fonts.ready, mark?.decode().catch(() => {})];
    const entrance = new Promise<void>((resolve) => {
      minimum = setTimeout(resolve, 900);
    });
    void Promise.all([...assets, entrance]).then(finish);
    const fallback = setTimeout(finish, 2200);
    return () => {
      cancelled = true;
      clearTimeout(minimum);
      clearTimeout(fallback);
    };
  }, [splash]);
  return (
    <>
      <div
        ref={root}
        className="b-experience"
        data-ready={ready}
        inert={splash || undefined}
      >
        <ReplayContext value={replay}>{children}</ReplayContext>
      </div>
      <AnimatePresence>
        {splash && (
          <motion.div
            className="b-splash"
            key="splash"
            initial={{ clipPath: "inset(0% 0% 0% 0%)" }}
            exit={{ clipPath: "inset(0% 0% 100% 0%)" }}
            transition={{
              duration: reduced ? 0 : 0.65,
              ease: [0.76, 0, 0.24, 1],
            }}
          >
            <div className="b-splash-grid" aria-hidden="true" />
            <div className="b-splash-center" role="status">
              <FoldedPaperLoader />
              <span>每一段经历，都有新的可能。</span>
              <small>MOGE / YOUR NEXT CHAPTER</small>
            </div>
            <button className="b-splash-skip" onClick={skip}>
              跳过开场 ↗
            </button>
            <span className="b-splash-bottom">把经历，写成一张能投的纸。</span>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
