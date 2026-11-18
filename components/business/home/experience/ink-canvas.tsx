"use client";

import { useEffect, useRef } from "react";
import type P5 from "p5";
import { type MotionValue, useReducedMotion } from "motion/react";
import { drawInkField } from "@/features/home/ink/ink-field";

export function InkCanvas({
  progress,
  dark = false,
}: {
  progress?: MotionValue<number>;
  dark?: boolean;
}) {
  const host = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  useEffect(() => {
    const node = host.current;
    if (!node) return;
    let disposed = false;
    let sketch: P5 | undefined;
    let visible = false;
    let frame = 0;
    const draw = () => {
      if (
        !disposed &&
        visible &&
        document.visibilityState === "visible" &&
        !frame
      )
        frame = requestAnimationFrame(() => {
          frame = 0;
          sketch?.redraw();
        });
    };
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible) draw();
    });
    observer.observe(node);
    const resize = new ResizeObserver(() => {
      if (sketch && node.clientWidth && node.clientHeight) {
        sketch.resizeCanvas(node.clientWidth, node.clientHeight, true);
        draw();
      }
    });
    resize.observe(node);
    const unsubscribe = reduced ? undefined : progress?.on("change", draw);
    document.addEventListener("visibilitychange", draw);
    void import("p5")
      .then(({ default: P5 }) => {
        if (disposed) return;
        sketch = new P5((p) => {
          p.setup = () => {
            p.createCanvas(node.clientWidth || 850, node.clientHeight || 630);
            p.pixelDensity(Math.min(window.devicePixelRatio, 1.5));
            p.randomSeed(20261114);
            p.noiseSeed(20261114);
            p.noLoop();
          };
          p.draw = () =>
            drawInkField(p, {
              seed: 20261114,
              strands: window.innerWidth < 641 ? 54 : 78,
              tension: 0.8,
              fold: reduced ? 0.8 : (progress?.get() ?? 0),
              time: 0,
              dark,
            });
        }, node);
      })
      .catch(() => {
        /* The CSS paper composition remains usable without canvas. */
      });
    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      unsubscribe?.();
      observer.disconnect();
      resize.disconnect();
      document.removeEventListener("visibilitychange", draw);
      sketch?.remove();
    };
  }, [progress, reduced, dark]);
  return <div ref={host} className="b-ink-canvas" aria-hidden="true" />;
}
