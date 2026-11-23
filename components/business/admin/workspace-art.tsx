"use client";

import { useEffect, useRef } from "react";

/** 为工作台入口绘制可复现的等距波纹，作为无交互、无循环的装饰层。 */
export function WorkspaceArt() {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const element = canvas.current;
    const ctx = element?.getContext("2d");
    if (!element || !ctx) return;

    const width = 164;
    const height = 92;
    const scale = Math.min(2, window.devicePixelRatio || 1);
    element.width = Math.round(width * scale);
    element.height = Math.round(height * scale);
    ctx.scale(scale, scale);

    // 固定种子控制起始相位，线条共享连续的波场，重渲染时纹理不会跳变。
    let seed = 20261121;
    const sample = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 0x1_0000_0000;
    };
    const phase = sample() * Math.PI * 2;
    const bend = 19 + sample() * 8;
    const ink = ctx.createLinearGradient(20, height, width, 0);
    ink.addColorStop(0, "rgba(89, 140, 251, 0)");
    ink.addColorStop(0.52, "rgba(100, 160, 255, 0.32)");
    ink.addColorStop(1, "rgba(170, 143, 255, 0.82)");
    ctx.strokeStyle = ink;
    ctx.lineWidth = 0.8;

    for (let row = 0; row < 18; row++) {
      ctx.beginPath();
      for (let x = 0; x <= width; x += 2) {
        const t = x / width;
        const y =
          32 +
          row * 4.5 -
          t * 51 +
          Math.sin(t * 7 + row * 0.14 + phase) * bend * t;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  }, []);

  return (
    <canvas ref={canvas} className="adm-workspace-art" aria-hidden="true" />
  );
}
