"use client";

import { useEffect, useRef } from "react";

/** 在积分摘要的留白处绘制固定种子的流线，一次绘制即可得到稳定的纹理。 */
export function CreditFlowArt() {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const element = canvas.current;
    const context = element?.getContext("2d");
    if (!element || !context) return;

    const width = 520;
    const height = 104;
    const scale = Math.min(window.devicePixelRatio || 1, 2);
    element.width = Math.round(width * scale);
    element.height = Math.round(height * scale);
    context.scale(scale, scale);

    // 固定种子只控制波场相位，让不同流线沿同一方向收束。
    const seed = (Math.imul(2701, 1664525) + 1013904223) >>> 0;
    const phase = (seed / 0x1_0000_0000) * Math.PI * 2;
    context.strokeStyle = getComputedStyle(element).color;
    context.lineWidth = 0.8;
    for (let row = 0; row < 22; row++) {
      let y = 20 + row * 4.2;
      context.beginPath();
      context.moveTo(0, y);
      for (let x = 4; x <= width; x += 4) {
        const progress = x / width;
        const field = Math.sin(progress * 8 + phase + y / 66);
        const drift = Math.cos(progress * 4 - y / 48);
        y += (field * 0.62 + drift * 0.38) * Math.sin(progress * Math.PI);
        context.lineTo(x, y);
      }
      context.stroke();
    }
  }, []);

  return (
    <canvas ref={canvas} className="adm-user-credits__art" aria-hidden="true" />
  );
}
