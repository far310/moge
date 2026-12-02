"use client";

import Link from "next/link";
import { Tabs, Button } from "@heroui/react";
import { useEffect, useState, type ReactNode } from "react";
import {
  motion,
  useReducedMotion,
  useSpring,
  useTransform,
  useScroll,
} from "motion/react";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  ArrowUpRight,
  Asterisk,
  Check,
  CheckCheck,
  Cloud,
  Code2,
  Download,
  FileText,
  MousePointer2,
  Palette,
  ShieldCheck,
  Sparkles,
  Users,
  Send,
  Link2,
} from "lucide-react";
import { Header, Footer } from "@/components/common/layout/public-shell";
import { LandingExperience, ReplayIntro } from "./experience/landing-experience";
import { InkCanvas } from "./experience/ink-canvas";
import { ScrollStory } from "./experience/scroll-story";
import { AiTemplateDemo } from "./experience/ai-template-demo";
import { TemplateGallery } from "./experience/template-gallery";
import { ResumePaper } from "../resume/resume-paper";
import { sampleMarkdown } from "@/features/templates/config/templates";
import type { ResumeTemplate } from "@/types/business/templates/catalog";
import { defaultAppearance } from "@/features/resume/model/model";
import { useStatus } from "@/features/platform/availability/queries";

const ease = [0.22, 1, 0.36, 1] as const;
function Reveal({
  children,
  className = "",
  delay = 0,
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
}) {
  const reduced = useReducedMotion();
  return (
    <motion.div
      className={className}
      initial={reduced ? false : { opacity: 0, transform: "translateY(24px)" }}
      whileInView={{ opacity: 1, transform: "translateY(0px)" }}
      viewport={{ once: true, amount: 0.12 }}
      transition={{ duration: 0.6, ease, delay: reduced ? 0 : delay }}
    >
      {children}
    </motion.div>
  );
}

/** Native paper composition; the original brand mark stays unchanged. */
function PaperSculpture() {
  const reduced = useReducedMotion();
  const rotateX = useSpring(0, { mass: 1, stiffness: 100, damping: 20 });
  const rotateY = useSpring(0, { mass: 1, stiffness: 100, damping: 20 });
  const transform = useTransform(
    () =>
      "perspective(1000px) rotateX(" +
      rotateX.get() +
      "deg) rotateY(" +
      rotateY.get() +
      "deg)",
  );
  return (
    <div
      className="b-sculpture"
      onPointerMove={(event) => {
        if (
          reduced ||
          event.pointerType !== "mouse" ||
          !window.matchMedia("(hover: hover) and (pointer: fine)").matches
        )
          return;
        const r = event.currentTarget.getBoundingClientRect();
        rotateX.set((0.5 - (event.clientY - r.top) / r.height) * 8);
        rotateY.set(((event.clientX - r.left) / r.width - 0.5) * 10);
      }}
      onPointerLeave={() => {
        rotateX.set(0);
        rotateY.set(0);
      }}
      aria-hidden="true"
    >
      <InkCanvas />
      <span className="b-orbit b-orbit-one" />
      <span className="b-orbit b-orbit-two" />
      <span className="b-art-coordinate">YOUR STORY, IN GOOD SHAPE.</span>
      <motion.div
        className="b-paper-assembly"
        style={{ transform: reduced ? "none" : transform }}
      >
        <div className="b-art-sheet b-art-back" />
        <div className="b-art-sheet b-art-middle" />
        <div className="b-art-sheet b-art-front">
          <div className="b-art-person">
            <span>M.</span>
            <div>
              <b>墨格</b>
              <small>把热爱，写进下一站。</small>
            </div>
          </div>
          <div className="b-art-rule" />
          <span className="b-art-section">关于我的可能</span>
          <div className="b-art-lines">
            <i />
            <i />
            <i />
          </div>
          <span className="b-art-section">每一步，都算数</span>
          <div className="b-art-lines">
            <i />
            <i />
            <i />
            <i />
          </div>
          <div className="b-art-signature">
            Designed to be you. <ArrowUpRight size={20} />
          </div>
          <span className="b-page-fold" />
        </div>
        <div className="b-logo-tile">
          <img src="/brand/mark.svg" alt="" />
        </div>
      </motion.div>
      <div className="b-art-chip">
        <CheckCheck size={15} /> 经历就位，准备出发。
      </div>
      <Send className="b-paper-plane" strokeWidth={1} />
      <span className="b-art-star b-star-one">✦</span>
      <span className="b-art-star b-star-two">✦</span>
    </div>
  );
}

const demoSource =
  "# 墨格\n全栈工程师 / AI 应用工程师\n\n## 个人简介\n将复杂需求，变成清晰的产品。\n\n## 工作经历\n### 云合科技 · 高级前端工程师\n2021.10 — 至今\n- 用技术，创造真实价值。\n- 服务 **20,000+** 企业用户。\n\n## 项目经验\n### ACP 智能视觉检测系统\n- 从一个想法，到真实的改变。";
const accents = ["#4f6ee5", "#8b5cf6", "#0f172a"];
function ProductDemo() {
  const [mode, setMode] = useState("source");
  const [markdown, setMarkdown] = useState(demoSource);
  const [color, setColor] = useState(accents[0]);
  const reduced = useReducedMotion();
  return (
    <div className="b-demo-window">
      <div className="b-demo-chrome">
        <div className="b-window-dots">
          <i />
          <i />
          <i />
        </div>
        <span>
          <img src="/brand/mark.svg" alt="" /> 墨格 · 简历工作室
        </span>
        <span className="b-demo-saved">
          <CheckCheck size={13} /> 内容实时预览
        </span>
      </div>
      <Tabs
        selectedKey={mode}
        onSelectionChange={(key) => setMode(String(key))}
        className="b-editor-tabs"
      >
        <div className="b-demo-toolbar">
          <Tabs.ListContainer>
            <Tabs.List aria-label="产品预览模式">
              <Tabs.Tab id="source">
                <Code2 size={15} /> Markdown
                <Tabs.Indicator />
              </Tabs.Tab>
              <Tabs.Tab id="visual">
                <FileText size={15} /> 可视化
                <Tabs.Indicator />
              </Tabs.Tab>
            </Tabs.List>
          </Tabs.ListContainer>
          <span className="b-demo-example">交互演示</span>
          <Link href="/resumes" className="b-demo-export">
            <Download size={14} /> 制作并导出
          </Link>
        </div>
        {["source", "visual"].map((key) => (
          <Tabs.Panel id={key} key={key} className="b-demo-panel">
            <motion.div
              key={mode}
              className={
                "b-demo-content " + (mode === "visual" ? "is-visual" : "")
              }
              initial={
                reduced ? false : { opacity: 0, transform: "translateY(6px)" }
              }
              animate={{ opacity: 1, transform: "translateY(0px)" }}
              transition={{ duration: 0.18, ease }}
            >
              {mode === "source" ? (
                <div className="b-code-pane">
                  <div className="b-code-file">
                    <span /> resume.md <span>MD</span>
                  </div>
                  <textarea
                    className="b-source-input"
                    aria-label="试写 Markdown（演示，不保存）"
                    value={markdown}
                    onChange={(event) => setMarkdown(event.target.value)}
                    spellCheck={false}
                    maxLength={12000}
                  />
                  <div className="b-code-status">
                    <Code2 size={12} /> 写下内容，右侧即刻成稿。
                  </div>
                </div>
              ) : (
                <div className="b-visual-tools">
                  <span>内容结构</span>
                  {[
                    "基本信息",
                    "个人简介",
                    "工作经历",
                    "项目经验",
                    "教育背景",
                    "专业技能",
                  ].map((label, i) => (
                    <div key={label}>
                      <FileText size={14} />
                      <span>{label}</span>
                      <small>{String(i + 1).padStart(2, "0")}</small>
                    </div>
                  ))}
                  <p>
                    可视化整理经历
                    <br />
                    像写文档一样自然。
                  </p>
                </div>
              )}
              <div className="b-preview-pane">
                <div className="b-paper-caption">
                  <span>A4 · 实时预览</span>
                  <span>100%</span>
                </div>
                <div className="b-resume-preview">
                  <ResumePaper
                    markdown={markdown}
                    compact
                    appearance={{ ...defaultAppearance, color }}
                  />
                </div>
              </div>
            </motion.div>
          </Tabs.Panel>
        ))}
      </Tabs>
      <div className="b-demo-bottom">
        <span>
          <ShieldCheck size={13} /> 试写不保存，去工作台正式创作。
        </span>
        <fieldset className="b-color-options">
          <legend>试试配色</legend>
          {accents.map((accent, index) => (
            <label className="b-color-button" key={accent}>
              <input
                type="radio"
                name="demo-accent"
                value={accent}
                aria-label={"预览" + ["品牌蓝", "紫色", "深墨"][index] + "配色"}
                checked={color === accent}
                onChange={() => setColor(accent)}
              />
              <i style={{ background: accent }} aria-hidden="true">
                {color === accent && <Check size={11} />}
              </i>
            </label>
          ))}
        </fieldset>
      </div>
    </div>
  );
}

const stories = [
  {
    id: "write",
    number: "01",
    icon: Code2,
    title: "先写好，再变好",
    description:
      "可视化与 Markdown 两种方式，让想法顺畅落笔。从整份诊断，到选区修改和整篇翻译。",
  },
  {
    id: "design",
    number: "02",
    icon: Palette,
    title: "让内容，长成你的样子",
    description:
      "选择模板、调整主题和留白。专业的版式，把每一段经历放在恰好的位置。",
  },
  {
    id: "share",
    number: "03",
    icon: Users,
    title: "准备好，就一起出发",
    description:
      "邀请伙伴实时编辑、发布预览链接，或导出 PDF。分享与下载权限，始终由你掌握。",
  },
];
/** 在制作流程内演示 AI 写作、版式切换和协作。 */
function StoryDemo() {
  const [selected, setSelected] = useState("write");
  const [vertical, setVertical] = useState(false);
  const [aiMode, setAiMode] = useState("edit");
  const [editStep, setEditStep] = useState("original");
  const [writingMenu, setWritingMenu] = useState(false);
  const [layout, setLayout] = useState<"classic" | "minimal">("classic");
  const reduced = useReducedMotion();
  useEffect(() => {
    const media = window.matchMedia("(min-width: 641px)");
    const update = () => setVertical(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  return (
    <Tabs
      orientation={vertical ? "vertical" : "horizontal"}
      selectedKey={selected}
      onSelectionChange={(key) => setSelected(String(key))}
      className="b-story-tabs"
    >
      <Tabs.ListContainer className="b-story-navigation">
        <Tabs.List aria-label="探索墨格的制作流程">
          {stories.map(({ id, number, icon: Icon, title, description }) => (
            <Tabs.Tab key={id} id={id} className="b-story-step">
              <span className="b-step-number">{number}</span>
              <span>
                <b>{title}</b>
                <span>{description}</span>
              </span>
              <Icon size={20} />
              <Tabs.Indicator />
            </Tabs.Tab>
          ))}
        </Tabs.List>
      </Tabs.ListContainer>
      <div className="b-story-stage">
        {stories.map(({ id }) => (
          <Tabs.Panel key={id} id={id}>
            <motion.div
              key={selected}
              initial={
                reduced ? false : { opacity: 0, transform: "translateY(12px)" }
              }
              animate={{ opacity: 1, transform: "translateY(0px)" }}
              transition={{ duration: 0.25, ease }}
            >
              {id === "write" && (
                <div className="b-ai-demo">
                  <div className="b-visual-label">
                    <Sparkles size={16} /> 墨格 AI <span>交互示例</span>
                  </div>
                  {/* 用预设内容走完建议预览和确认流程。 */}
                  <div className="b-style-controls b-ai-options" role="group" aria-label="AI 写作示例">
                    {[
                      { id: "edit", label: "选区修改" },
                      { id: "diagnose", label: "整份诊断" },
                      { id: "translate", label: "整篇翻译" },
                    ].map(({ id, label }) => (
                      <Button key={id} aria-pressed={aiMode === id}
                        variant={aiMode === id ? "primary" : "secondary"} onPress={() => setAiMode(id)}>
                        {label}
                      </Button>
                    ))}
                  </div>
                  {aiMode === "edit" && <>
                    <div className="b-ai-document" aria-live="polite">
                      <small>{editStep === "applied" ? "已应用 · 项目经历" : "选区 · 项目经历"}</small>
                      {editStep !== "applied" && <p>负责配置台改版，整理权限设置、合并重复入口。</p>}
                      {editStep !== "original" && <>
                        <small>{editStep === "preview" ? "润色建议" : "修改后的表达"}</small>
                        <p className="is-polished">主导配置台改版，梳理权限设置流程，并合并重复入口。</p>
                      </>}
                    </div>
                    <div className="b-style-controls b-ai-options">
                      <Button variant="primary" onPress={() => setEditStep(
                        editStep === "original" ? "preview" : editStep === "preview" ? "applied" : "original"
                      )}>
                        {editStep === "original" ? "预览润色" : editStep === "preview" ? "确认替换" : "重看示例"}
                      </Button>
                      {editStep === "preview" && <Button variant="secondary" onPress={() => setEditStep("original")}>保留原文</Button>}
                      <Button variant="secondary" aria-expanded={writingMenu} aria-controls="ai-writing-options"
                        onPress={() => setWritingMenu(!writingMenu)}>/ 写作菜单</Button>
                    </div>
                    <div id="ai-writing-options" hidden={!writingMenu} className="b-stage-note">
                      继续写作 · 问 AI
                    </div>
                    <p className="b-stage-note">选中文字还能扩写、缩写或纠错。</p>
                  </>}
                  {aiMode === "diagnose" && <div className="b-ai-document">
                    <small>诊断建议 · 项目经历</small>
                    <p><mark>负责配置台改版</mark>，整理权限设置、合并重复入口。</p>
                    <div className="b-ai-selection">
                      <Sparkles size={14} />
                      <span>你写清了负责的内容。可以补充改版后配置耗时或使用反馈，让读者看到结果。</span>
                    </div>
                  </div>}
                  {aiMode === "translate" && <>
                    <div className="b-ai-translation">
                      <div className="b-ai-document" lang="zh-CN">
                        <small>中文原稿</small>
                        <h3>项目经历</h3>
                        <ul><li>梳理权限设置流程</li><li>合并重复入口</li></ul>
                      </div>
                      <div className="b-ai-document" lang="en">
                        <small>English</small>
                        <h3>Projects</h3>
                        <ul><li>Mapped the permission setup flow</li><li>Consolidated duplicate entry points</li></ul>
                      </div>
                    </div>
                    <p className="b-stage-note">翻译整份正文，保留标题、列表、双栏和样式，确认后应用。</p>
                  </>}
                </div>
              )}
              {id === "design" && (
                <div className="b-style-demo">
                  <div className="b-visual-label">
                    <Palette size={16} /> 版式不同，依然是你{" "}
                    <span>点击切换</span>
                  </div>
                  <div className="b-style-sheet">
                    <ResumePaper
                      markdown={sampleMarkdown}
                      compact
                      appearance={{
                        ...defaultAppearance,
                        theme: layout === "classic" ? "moge" : "minimal",
                        layout,
                      }}
                    />
                  </div>
                  <div className="b-style-controls">
                    {[
                      { id: "classic", label: "经典蓝调" },
                      { id: "minimal", label: "极简留白" },
                    ].map((item) => (
                      <Button
                        variant={layout === item.id ? "primary" : "secondary"}
                        aria-pressed={layout === item.id}
                        key={item.id}
                        onPress={() =>
                          setLayout(item.id as "classic" | "minimal")
                        }
                      >
                        {item.label}
                      </Button>
                    ))}
                  </div>
                </div>
              )}
              {id === "share" && (
                <div className="b-share-demo">
                  <div className="b-visual-label">
                    <Users size={16} /> 好的表达，一起打磨 <span>协作示例</span>
                  </div>
                  <div className="b-share-avatars">
                    <i>你</i>
                    <i>伙伴</i>
                    <span>
                      <span /> 实时协作
                    </span>
                  </div>
                  <div className="b-share-document">
                    <small>项目经验</small>
                    <h3>
                      让做过的事，
                      <br />
                      成为被看见的价值。
                    </h3>
                    <p>
                      <span>推动产品从 0 到 1 落地</span>
                      <MousePointer2 size={20} />
                      <b>伙伴</b>
                    </p>
                  </div>
                  <div className="b-share-methods">
                    <span>
                      <Link2 size={15} /> 可关闭的分享链接
                    </span>
                    <span>
                      <Download size={15} /> 独立 PDF 下载开关
                    </span>
                  </div>
                  <Link href="/account" className="b-text-link">
                    了解云端空间 <ArrowUpRight size={16} />
                  </Link>
                </div>
              )}
            </motion.div>
          </Tabs.Panel>
        ))}
      </div>
    </Tabs>
  );
}

/** 渲染品牌首页、简历编辑演示与产品入口。 */
export function Landing() {
  const reduced = useReducedMotion();
  const { scrollYProgress } = useScroll();
  const progress = useTransform(
    scrollYProgress,
    (value) => "scaleX(" + value + ")",
  );
  const { data: templates = [] } = useQuery<ResumeTemplate[]>({
    queryKey: ["templates"],
    queryFn: async () => {
      const r = await fetch("/api/templates");
      if (!r.ok) throw Error("模板暂不可用");
      return r.json();
    },
  });
  const config = useStatus().data?.config;
  return (
    <LandingExperience>
      <div className="mg-site mg-brand-home">
        {!reduced && (
          <motion.div
            className="b-reading-progress"
            style={{ transform: progress }}
            aria-hidden="true"
          />
        )}
        <Header />
        <main id="main-content" tabIndex={-1}>
          <section className="b-hero b-container">
            <div className="b-hero-copy">
              <Reveal>
                <span className="b-eyebrow">
                  <span /> MOGE / 为你的下一站而写
                </span>
              </Reveal>
              <Reveal delay={0.06}>
                <h1>
                  把经历，
                  <br />
                  写成一张
                  <br />
                  <span>能投的纸。</span>
                  <Asterisk className="b-heading-spark" aria-hidden="true" />
                </h1>
              </Reveal>
              <Reveal delay={0.12}>
                <p className="b-hero-description">
                  从第一行文字，到一份拿得出手的简历。
                  <br />
                  写作、排版、协作，让好的经历被看见。
                </p>
                <div className="b-hero-actions">
                  <Link href="/resumes" className="b-button b-button-primary">
                    开始制作简历 <ArrowUpRight size={19} />
                  </Link>
                  <a href="#ai-writing" className="b-text-link">
                    看看 AI 能做什么 <ArrowRight size={17} />
                  </a>
                </div>
                <div className="b-hero-promises">
                  <span>
                    <Check size={14} /> 钱包登录
                  </span>
                  <span>
                    <Check size={14} /> 云端保存
                  </span>
                  <span>
                    <Check size={14} /> 免费导出 PDF
                  </span>
                </div>
              </Reveal>
            </div>
            <Reveal className="b-hero-art" delay={0.1}>
              <PaperSculpture />
            </Reveal>
            <div className="b-hero-footnote">
              <span>写下经历，也写下可能。</span>
              <a href="#story">
                向下探索 <ArrowRight size={14} />
              </a>
              <ReplayIntro />
            </div>
          </section>
          <ScrollStory />
          <section className="b-product-section" id="product-demo">
            <div className="b-container">
              <Reveal className="b-product-heading">
                <span className="b-eyebrow">从文字到成稿 / IN REAL TIME</span>
                <h2>
                  左边是经历。
                  <br className="b-mobile-break" />
                  右边是下一站。
                </h2>
                <p>不用在文字和排版之间来回切换，专注把自己讲清楚。</p>
              </Reveal>
              <Reveal className="b-product-frame">
                <ProductDemo />
              </Reveal>
              <div className="b-product-values">
                {[
                  { icon: Code2, label: "双模式编辑", text: "按习惯，自由写" },
                  { icon: Palette, label: "专业模板", text: "好内容，好呈现" },
                  { icon: Users, label: "实时协作", text: "一起磨出好表达" },
                  {
                    icon: Download,
                    label: "多格式导出",
                    text: "准备好，即刻出发",
                  },
                ].map(({ icon: Icon, label, text }, i) => (
                  <Reveal key={label} delay={i * 0.05}>
                    <Icon size={21} />
                    <b>{label}</b>
                    <span>{text}</span>
                  </Reveal>
                ))}
              </div>
            </div>
          </section>
          <section className="b-section b-container" id="features">
            <Reveal className="b-section-heading">
              <div>
                <span className="b-eyebrow">01 / 写作是一段有方向的旅程</span>
                <h2>
                  从“做过什么”，
                  <br />
                  到“我能带来什么”。
                </h2>
              </div>
              <p>
                内容更清晰，风格更合适。
                <br />
                每一步，都向更好的表达靠近。
              </p>
            </Reveal>
            <Reveal className="b-ai-writing" >
              <div id="ai-writing" className="b-ai-writing-intro">
                {/* 在交互示例前直接说明 AI 简历修改的用法。 */}
                <p>
                  AI 简历修改支持整份诊断。选中工作经历、项目描述或自我介绍，即可润色、扩写、缩写或纠错。可以先对比原文和建议，再决定是否替换。
                </p>
                <a href="#ai-templates" className="b-text-link">
                  看看 AI 模板风格 <ArrowRight size={17} />
                </a>
              </div>
              <StoryDemo />
            </Reveal>
          </section>
          <AiTemplateDemo />
          <TemplateGallery templates={templates} />
          <section className="b-manifesto b-container">
            <Reveal className="b-manifesto-art">
              <img src="/brand/mark.svg" alt="墨格折页 M 品牌标志" />
              <span className="b-manifesto-orbit" />
              <span>
                YOUR WORDS.
                <br />
                YOUR WAY.
              </span>
            </Reveal>
            <Reveal className="b-manifesto-copy">
              <span className="b-eyebrow">03 / 你的经历，由你掌握</span>
              <h2>
                先安心写。
                <br />
                再决定，让谁看见。
              </h2>
              <p>
                钱包签名登录，简历与版本保存到你的云端空间。分享只读预览或邀请伙伴编辑，开启与关闭都由你决定。
              </p>
              <div className="b-manifesto-details">
                <span>
                  <ShieldCheck size={18} />
                  云端创作
                </span>
                <span>
                  <Cloud size={18} />
                  可选云端同步
                </span>
                <span>
                  <Link2 size={18} />
                  可控的分享
                </span>
              </div>
              <Link href="/account" className="b-text-link">
                探索你的云端空间 <ArrowUpRight size={18} />
              </Link>
            </Reveal>
          </section>
          <section
            className="b-section b-pricing-section b-container"
            id="pricing"
          >
            <Reveal className="b-section-heading">
              <div>
                <span className="b-eyebrow">04 / 为下一站，留一点空间</span>
                <h2>
                  轻松开始。
                  <br />
                  长久相伴。
                </h2>
              </div>
              <p>
                云端写作与导出，免费开始。
                <br />
                想要更多，再选择永久 VIP。
              </p>
            </Reveal>
            <div className="b-plan-grid">
              <Reveal className="b-plan">
                <span className="b-plan-kicker">日常准备 / FREE</span>
                <div className="b-plan-price">
                  <h3>免费</h3>
                  <span>随时开始，从容准备。</span>
                </div>
                <ul>
                  <li>
                    <Check />
                    云端编辑与免费导出
                  </li>
                  <li>
                    <Check />
                    免费模板与排版工具
                  </li>
                  <li>
                    <Check />
                    云端 {config?.quotas.freeCount ?? 3} 份简历 ·{" "}
                    {config?.quotas.freeMB ?? 10} MB
                  </li>
                  <li>
                    <Check />
                    每天 {config?.quotas.freeAI ?? 3} 次 AI 任务
                  </li>
                </ul>
                <Link href="/resumes" className="b-button b-button-outline">
                  开始制作 <ArrowRight size={17} />
                </Link>
              </Reveal>
              <Reveal className="b-plan b-plan-vip" delay={0.06}>
                <div className="b-plan-label">
                  <span className="b-plan-kicker">更多可能 / 永久 VIP</span>
                  <span>
                    <Sparkles size={13} />
                    一次支持，长期拥有
                  </span>
                </div>
                <div className="b-plan-price">
                  <h3>
                    {config?.payment.amount || "1"}
                    <small>{config?.payment.symbol || "u"}</small>
                  </h3>
                  <span>一次付款 · 不自动续费</span>
                </div>
                <ul>
                  <li>
                    <Check />
                    解锁全部高级模板
                  </li>
                  <li>
                    <Check />
                    云端 {config?.quotas.vipCount ?? 50} 份简历 ·{" "}
                    {config?.quotas.vipMB ?? 100} MB
                  </li>
                  <li>
                    <Check />
                    每天 {config?.quotas.vipAI ?? 30} 次 AI 任务
                  </li>
                  <li>
                    <Check />
                    为不同机会，保留更多投递版本
                  </li>
                </ul>
                <Link href="/account?tab=membership" className="b-button b-button-primary">
                  了解会员权益 <ArrowUpRight size={17} />
                </Link>
                <small className="b-payment-note">
                  网络、币种与金额以订单为准，Gas 另付。
                </small>
              </Reveal>
            </div>
          </section>
          <section className="b-final">
            <div className="b-final-lines" aria-hidden="true" />
            <img
              className="b-final-ink"
              src="/brand/folded-order.png"
              alt=""
              loading="lazy"
              aria-hidden="true"
            />
            <Reveal>
              <span className="b-eyebrow">MAKE YOUR NEXT CHAPTER.</span>
              <h2>
                每一段经历，
                <br />
                都能折出新的可能。
              </h2>
              <Link href="/resumes" className="b-button b-button-white">
                写下我的下一站 <ArrowUpRight size={20} />
              </Link>
              <p>把经历，写成一张能投的纸。</p>
            </Reveal>
            <div className="b-final-paper" aria-hidden="true">
              <img src="/brand/mark.svg" alt="" />
              <span />
              <span />
              <span />
            </div>
          </section>
        </main>
        <Footer />
      </div>
    </LandingExperience>
  );
}
