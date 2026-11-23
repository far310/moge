"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import {
  useMotionValueEvent,
  useReducedMotion,
  useScroll,
  motion,
  useTransform,
} from "motion/react";
import { ArrowLeft, ArrowRight, ArrowUpRight, Layers3 } from "lucide-react";
import { Button } from "@heroui/react";
import { ResumePaper } from "@/components/business/resume/resume-paper";
import type { ResumeTemplate } from "@/types/business/templates/catalog";
import { defaultAppearance } from "@/features/resume/model/model";

export function TemplateGallery({
  templates,
}: {
  templates: ResumeTemplate[];
}) {
  const root = useRef<HTMLElement>(null);
  const rail = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  const [distance, setDistance] = useState(0);
  const [desktop, setDesktop] = useState(false);
  const [position, setPosition] = useState(0);
  const { scrollYProgress } = useScroll({
    target: root,
    offset: ["start start", "end end"],
  });
  const active = desktop && !reduced && distance > 0;
  useEffect(() => {
    const media = matchMedia(
      "(min-width: 901px) and (min-height: 650px) and (pointer: fine)",
    );
    const update = () => {
      setDesktop(media.matches);
      if (rail.current)
        setDistance(
          Math.max(0, rail.current.scrollWidth - rail.current.clientWidth),
        );
    };
    const observer = new ResizeObserver(update);
    if (rail.current) observer.observe(rail.current);
    media.addEventListener("change", update);
    update();
    return () => {
      observer.disconnect();
      media.removeEventListener("change", update);
    };
  }, [templates.length]);
  useMotionValueEvent(scrollYProgress, "change", (value) => {
    if (active && rail.current) rail.current.scrollLeft = value * distance;
  });
  const go = (amount: number, instant = false) => {
    const node = rail.current;
    if (!node) return;
    const next = Math.max(
      0,
      Math.min(distance, node.scrollLeft + amount * (node.clientWidth * 0.7)),
    );
    if (active && root.current)
      window.scrollTo({
        top: window.scrollY + root.current.getBoundingClientRect().top + next,
        behavior: instant ? "instant" : "smooth",
      });
    else
      node.scrollTo({
        left: next,
        behavior: reduced || instant ? "instant" : "smooth",
      });
  };
  const line = useTransform(scrollYProgress, (value) => `scaleX(${value})`);
  return (
    <section
      ref={root}
      className={
        "b-template-journey b-template-section" + (active ? " is-pinned" : "")
      }
      id="templates"
      style={active ? { height: `calc(100svh + ${distance}px)` } : undefined}
    >
      <div className="b-gallery-sticky">
        <div className="b-container">
          <div className="b-section-heading">
            <div>
              <span className="b-eyebrow">02 / A FORM FOR EVERY STORY</span>
              <h2>
                你的经历，
                <br />
                值得一个好版面。
              </h2>
            </div>
            <div className="b-gallery-heading-actions">
              <Link href="/templates" className="b-text-link">
                探索全部模板 <ArrowUpRight size={18} />
              </Link>
              <span>向下探索，版式在眼前展开。</span>
            </div>
          </div>
          <div
            ref={rail}
            className="b-gallery-rail"
            tabIndex={0}
            role="region"
            aria-label="模板横向画廊，左右方向键或下方按钮浏览"
            data-lenis-prevent
            onScroll={(e) => {
              const left = e.currentTarget.scrollLeft;
              setPosition(left);
              // Keep direct trackpad swipes and vertical progress in the same place.
              if (
                active &&
                root.current &&
                Math.abs(left - scrollYProgress.get() * distance) > 2
              )
                window.scrollTo({
                  top:
                    window.scrollY +
                    root.current.getBoundingClientRect().top +
                    left,
                  behavior: "instant",
                });
            }}
            onKeyDown={(e) => {
              if (
                e.target !== e.currentTarget ||
                !["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)
              )
                return;
              e.preventDefault();
              go(
                e.key === "Home"
                  ? -10
                  : e.key === "End"
                    ? 10
                    : e.key === "ArrowRight"
                      ? 1
                      : -1,
                true,
              );
            }}
          >
            {templates.slice(0, 4).map((t, i) => (
              <Link
                key={t.id}
                href={"/templates?template=" + t.id}
                className="b-template-card"
                onFocus={(e) => {
                  if (
                    active &&
                    root.current &&
                    rail.current &&
                    e.currentTarget.matches(":focus-visible")
                  ) {
                    const left = e.currentTarget.offsetLeft;
                    window.scrollTo({
                      top:
                        window.scrollY +
                        root.current.getBoundingClientRect().top +
                        Math.min(distance, left),
                      behavior: "instant",
                    });
                  }
                }}
              >
                <div className={"b-template-stage b-template-stage-" + i}>
                  <div className="b-template-top">
                    <span>
                      {String(i + 1).padStart(2, "0")} / {t.style}
                    </span>
                    <span>{t.premium ? "VIP" : "FREE"}</span>
                  </div>
                  <div className="b-template-paper">
                    <ResumePaper
                      markdown={t.markdown}
                      compact
                      appearance={t.publishedAppearance ?? {
                        ...defaultAppearance,
                        theme: t.theme,
                        color: t.color,
                        layout: t.publishedTheme?.style,
                        sidebarWidth: t.sidebarWidth,
                        css: t.publishedTheme?.css || "",
                      }}
                    />
                  </div>
                  <span className="b-template-open">
                    <ArrowUpRight size={20} />
                  </span>
                </div>
                <div className="b-template-meta">
                  <b>{t.name}</b>
                  <span>
                    查看模板 <ArrowUpRight size={14} />
                  </span>
                </div>
              </Link>
            ))}
          </div>
          {!templates.length && (
            <Link href="/templates" className="b-template-fallback">
              <Layers3 size={24} />
              去模板中心，找到适合你的起点 <ArrowRight size={18} />
            </Link>
          )}
          {templates.length > 0 && (
            <div className="b-gallery-footer">
              <span>找到适合你的表达方式</span>
              <div className="b-gallery-progress">
                <motion.i
                  style={{
                    transform: active
                      ? line
                      : `scaleX(${distance ? position / distance : 1})`,
                  }}
                />
              </div>
              <div>
                <Button
                  isIconOnly
                  variant="secondary"
                  aria-label="向左浏览模板"
                  isDisabled={position < 2}
                  onPress={() => go(-1)}
                >
                  <ArrowLeft size={18} />
                </Button>
                <Button
                  isIconOnly
                  variant="secondary"
                  aria-label="向右浏览模板"
                  isDisabled={position >= distance - 2}
                  onPress={() => go(1)}
                >
                  <ArrowRight size={18} />
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
