"use client";
import Link from "next/link";
import { motion, useReducedMotion } from "motion/react";
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  Columns2,
  Download,
  FileText,
  MousePointer2,
  Palette,
  ShieldCheck,
  Sparkles,
  Code2,
  LayoutTemplate,
  Cloud,
  Crown,
} from "lucide-react";
import { Header, Footer } from "./shell";
import { ResumePaper } from "./resume-paper";
import { sampleMarkdown, templates } from "@/lib/templates";
import { defaultAppearance } from "@/lib/model";
export function Landing() {
  const reduced = useReducedMotion();
  return (
    <>
      <Header />
      <main className="landing">
        <motion.section
          className="hero"
          initial={reduced ? false : { opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.65 }}
        >
          <div className="hero-copy">
            <div className="eyebrow">
              <span /> 为认真对待下一站的你
            </div>
            <h1>
              把经历，
              <br />
              写成一张<span className="gradient-text">能投的纸。</span>
            </h1>
            <p>
              专注表达，让排版交给墨格。
              <br />
              从第一行 Markdown，到下一份好机会。
            </p>
            <div className="hero-actions">
              <Link href="/resumes" className="primary-btn large">
                开始制作简历 <ArrowUpRight size={19} />
              </Link>
              <Link href="/templates" className="text-btn">
                先逛逛模板 <ArrowRight size={16} />
              </Link>
            </div>
            <div className="hero-promises">
              <span>
                <Check size={14} /> 无需登录
              </span>
              <span>
                <Check size={14} /> 免费导出
              </span>
              <span>
                <Check size={14} /> 本地保存
              </span>
            </div>
            <div className="hero-cloud-links" aria-label="云端服务">
              <Link href="/account">
                <Cloud size={16} /> 云端空间 <ArrowUpRight size={13} />
              </Link>
              <Link href="/vip">
                <Crown size={16} /> 永久 VIP <ArrowUpRight size={13} />
              </Link>
              <p>可选钱包登录，保存多份简历、分享与实时协作。</p>
            </div>
            <div className="hero-bottom-note">
              <span className="mini-avatar">M</span>
              <p>
                你的故事值得被看见。
                <br />
                <strong>让内容发光，让机会发生。</strong>
              </p>
            </div>
          </div>
          <div className="hero-art">
            <div className="art-orbit orbit-one" />
            <div className="art-orbit orbit-two" />
            <div className="floating-tag">
              <span>
                <Sparkles size={15} />
              </span>{" "}
              好的表达，从这里开始
            </div>
            <div className="hero-app">
              <div className="demo-top">
                <div className="window-dots">
                  <i />
                  <i />
                  <i />
                </div>
                <span>
                  <img src="/brand/mark.png" alt="" /> 墨格 · 我的简历
                </span>
                <div className="demo-saved">
                  <span /> 已保存
                </div>
              </div>
              <div className="demo-toolbar">
                <span className="active">
                  <Code2 size={13} /> Markdown
                </span>
                <span>
                  <Palette size={13} /> 主题
                </span>
                <span className="demo-export">
                  <Download size={12} /> 导出 PDF
                </span>
              </div>
              <div className="hero-editor">
                <div className="hero-code">
                  {[
                    "# 墨格",
                    "全栈工程师 / AI 应用工程师",
                    "",
                    "## 个人简介",
                    "将复杂需求，变成清晰的产品。",
                    "",
                    "## 工作经历",
                    "### 云合科技 · 高级前端工程师",
                    "2021.10 — 至今",
                    "- 用技术，创造真实价值。",
                    "- 服务 **20,000+** 企业用户。",
                    "",
                    "## 项目经验",
                    "### ACP 智能视觉检测系统",
                    "- 让每一个细节，都恰到好处。",
                    "",
                    "## 专业技能",
                    "React · TypeScript · Python",
                  ].map((line, i) => (
                    <div key={i}>
                      <span>{i + 1}</span>
                      <code
                        className={line.startsWith("#") ? "code-heading" : ""}
                      >
                        {line || " "}
                      </code>
                    </div>
                  ))}
                </div>
                <div className="hero-paper-wrap">
                  <ResumePaper markdown={sampleMarkdown} compact />
                </div>
              </div>
              <div className="demo-status">
                <span>Markdown × 简历</span>
                <span>让内容成为主角 ↗</span>
              </div>
            </div>
            <div className="floating-paper-note">
              <ShieldCheck size={21} />
              <div>
                <b>你的经历，只属于你</b>
                <small>匿名内容本地保存，可选登录同步</small>
              </div>
            </div>
            <div className="art-spark spark-one">✦</div>
            <div className="art-spark spark-two">+</div>
          </div>
        </motion.section>
        <div className="landing-strip">
          <span>
            轻一点的工具，<b>多一点的可能。</b>
          </span>
          <div>
            <Code2 /> Markdown 自由书写
          </div>
          <div>
            <Columns2 /> 所见即所得
          </div>
          <div>
            <FileText /> 专业 A4 排版
          </div>
          <div>
            <ShieldCheck /> 隐私优先
          </div>
        </div>
        <section className="features-section">
          <div className="section-heading">
            <div>
              <div className="eyebrow">LESS FORMATTING. MORE YOU.</div>
              <h2>好简历，不该被排版困住。</h2>
            </div>
            <p>
              少一点折腾，多一点专注。
              <br />
              每一个细节，都是为了让你更好地表达。
            </p>
          </div>
          <div className="feature-grid">
            {[
              [
                Code2,
                "01",
                "写作，自由一点",
                "在 Markdown 与可视化编辑间自由切换。想到什么，就写下来。",
                "blue",
              ],
              [
                Palette,
                "02",
                "风格，恰好是你",
                "精心设计的主题与灵活的排版设置，让经历拥有自己的气质。",
                "purple",
              ],
              [
                Download,
                "03",
                "机会，随时就绪",
                "PDF、长图或 Markdown。一份认真准备的简历，随时可以出发。",
                "green",
              ],
            ].map(([Icon, num, title, text, color]) => {
              const I = Icon as typeof Code2;
              return (
                <article key={String(num)} className="feature-card">
                  <div className={`feature-icon ${color}`}>
                    <I size={24} />
                  </div>
                  <span className="feature-num">{String(num)}</span>
                  <h3>{String(title)}</h3>
                  <p>{String(text)}</p>
                </article>
              );
            })}
          </div>
        </section>
        <section className="landing-templates">
          <div className="section-heading">
            <div>
              <div className="eyebrow">A GOOD PLACE TO START</div>
              <h2>从一个合适的起点开始。</h2>
            </div>
            <Link href="/templates" className="text-btn">
              浏览全部模板 <ArrowUpRight size={17} />
            </Link>
          </div>
          <div className="landing-template-grid">
            {templates.slice(0, 4).map((t, i) => (
              <Link
                href={`/templates?template=${t.id}`}
                key={t.id}
                className="landing-template"
              >
                <div className={`mini-paper-stage stage-${i}`}>
                  <div className="mini-paper-scale">
                    <ResumePaper
                      markdown={t.markdown}
                      compact
                      appearance={{
                        ...defaultAppearance,
                        theme: t.theme,
                        color: t.color,
                      }}
                    />
                  </div>
                </div>
                <div>
                  <b>{t.name}</b>
                  <span>
                    {t.style} <ArrowUpRight size={15} />
                  </span>
                </div>
              </Link>
            ))}
          </div>
        </section>
        <section className="last-cta">
          <div>
            <span className="eyebrow">YOUR NEXT CHAPTER</span>
            <h2>下一站，从这一页开始。</h2>
            <p>把你的经历，写成新的可能。</p>
          </div>
          <Link href="/resumes" className="primary-btn large">
            制作我的简历 <ArrowRight size={18} />
          </Link>
          <span className="cta-decoration" aria-hidden="true">
            M
          </span>
        </section>
      </main>
      <Footer />
    </>
  );
}
