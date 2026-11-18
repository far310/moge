"use client";

import { useRef } from "react";
import {
  motion,
  useReducedMotion,
  useScroll,
  useTransform,
} from "motion/react";
import { ArrowDown, ArrowUpRight } from "lucide-react";
import { InkCanvas } from "./ink-canvas";

const fragments = [
  ["一场从零开始的尝试", -210, -130, -12],
  ["把复杂问题讲清楚", 185, -170, 8],
  ["一次值得记录的突破", -220, 95, -5],
  ["和伙伴一起完成的项目", 195, 70, 10],
  ["那些认真做过的事", -40, 200, -6],
] as const;
function Fragment({
  text,
  x,
  y,
  rotation,
  progress,
}: {
  text: string;
  x: number;
  y: number;
  rotation: number;
  progress: ReturnType<typeof useScroll>["scrollYProgress"];
}) {
  const transform = useTransform(
    progress,
    [0.1, 0.7],
    [
      `translate(${x}px, ${y}px) rotate(${rotation}deg)`,
      "translate(0px, 0px) rotate(0deg)",
    ],
  );
  const opacity = useTransform(progress, [0, 0.35, 0.6], [0.8, 0.8, 0]);
  return (
    <motion.span
      className="b-experience-fragment"
      style={{ transform, opacity }}
      aria-hidden="true"
    >
      {text}
    </motion.span>
  );
}
export function ScrollStory() {
  const section = useRef<HTMLElement>(null);
  const reduced = useReducedMotion();
  const { scrollYProgress } = useScroll({
    target: section,
    offset: ["start start", "end end"],
  });
  const paperTransform = useTransform(
    scrollYProgress,
    [0.15, 0.8],
    [
      "translateY(60px) rotate(-8deg) scale(0.88)",
      "translateY(0px) rotate(0deg) scale(1)",
    ],
  );
  const paperOpacity = useTransform(scrollYProgress, [0.2, 0.65], [0.06, 1]);
  const oneOpacity = useTransform(scrollYProgress, [0, 0.3, 0.5], [1, 1, 0]);
  const twoOpacity = useTransform(scrollYProgress, [0.38, 0.65], [0, 1]);
  const line = useTransform(scrollYProgress, (value) => `scaleX(${value})`);
  return (
    <section
      ref={section}
      id="story"
      className="b-scroll-story"
      aria-label="从经历到成稿"
    >
      <div className="b-scroll-sticky b-container">
        <div className="b-scroll-copy">
          <span className="b-eyebrow">把散落的闪光，写成清晰的你。</span>
          <div className="b-scroll-titles">
            <motion.div style={reduced ? undefined : { opacity: oneOpacity }}>
              <small>01 / EVERY LITTLE THING</small>
              <h2>
                你走过的路，
                <br />
                都有迹可循。
              </h2>
              <p>
                项目、成长、每一次认真投入。
                <br />
                那些零散的片段，都是你的独特之处。
              </p>
            </motion.div>
            <motion.div
              className="b-scroll-second"
              style={reduced ? undefined : { opacity: twoOpacity }}
            >
              <small>02 / IN GOOD SHAPE</small>
              <h2>
                让每一份努力，
                <br />
                <em>都有好表达。</em>
              </h2>
              <p>
                文字找到秩序，经历有了形状。
                <br />
                现在，让下一站看见你的可能。
              </p>
            </motion.div>
          </div>
          <a href="#product-demo" className="b-scroll-continue">
            继续，看看如何成稿 <ArrowDown size={16} />
          </a>
        </div>
        <div className="b-scroll-art">
          <InkCanvas progress={scrollYProgress} dark />
          {!reduced &&
            fragments.map(([text, x, y, rotation]) => (
              <Fragment
                key={text}
                text={text}
                x={x}
                y={y}
                rotation={rotation}
                progress={scrollYProgress}
              />
            ))}
          <motion.div
            className="b-story-paper"
            style={
              reduced
                ? undefined
                : { transform: paperTransform, opacity: paperOpacity }
            }
            aria-hidden="true"
          >
            <div>
              <img src="/brand/mark.svg" alt="" />
              <span>
                我的下一站<small>YOUR STORY. WELL TOLD.</small>
              </span>
            </div>
            <i />
            <b>个人简介</b>
            <p>
              将复杂的需求，变成清晰的产品。
              <br />
              让每一次投入，都创造真实价值。
            </p>
            <b>值得被看见的经历</b>
            <p>从一个想法，到真实的改变。</p>
            <i />
            <i />
            <i />
            <span className="b-story-paper-note">
              准备好，从这里出发。
              <ArrowUpRight size={17} />
            </span>
          </motion.div>
        </div>
        <div className="b-scroll-meter" aria-hidden="true">
          <span>经历</span>
          <div>
            <motion.i style={{ transform: reduced ? "scaleX(1)" : line }} />
          </div>
          <span>成稿</span>
        </div>
      </div>
    </section>
  );
}
