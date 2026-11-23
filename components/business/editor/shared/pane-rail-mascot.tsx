"use client";

import { useEffect, useId, useRef } from "react";

/** 按窄栏所在的物理侧绘制机器人，人物从外侧探向中间；仅在桌面鼠标模式下跟随。 */
export function PaneRailMascot({ side }: { side: "left" | "right" }) {
  const clipId = useId();
  const iconRef = useRef<SVGSVGElement>(null);
  const eyesRef = useRef<SVGGElement>(null);
  const mirrored = side === "right";

  useEffect(() => {
    const icon = iconRef.current;
    const eyes = eyesRef.current;
    if (!icon || !eyes) return;

    const canTrack = window.matchMedia(
      "(min-width: 851px) and (any-hover: hover) and (any-pointer: fine) and (prefers-reduced-motion: no-preference)",
    );
    let frame = 0;
    let tracking = false;
    let pointerX = 0;
    let pointerY = 0;

    /** 每帧只取最后一次鼠标坐标，移动眼睛组而不触发 React 渲染。 */
    const track = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") return;
      pointerX = event.clientX;
      pointerY = event.clientY;
      if (frame) return;

      frame = window.requestAnimationFrame(() => {
        frame = 0;
        const { left, top, width, height } = icon.getBoundingClientRect();
        if (!width || !height) return;

        // 镜像后同步翻转双眼中心，平移仍按屏幕方向计算，最多约 2 像素。
        const eyeCenterX = (mirrored ? 512 - 200 : 200) / 512;
        const dx = pointerX - (left + eyeCenterX * width);
        const dy = pointerY - (top + (315 / 512) * height);
        const scale = 24 / Math.max(96, Math.hypot(dx, dy));
        eyes.style.transform = `translate(${(dx * scale).toFixed(2)}px, ${(dy * scale).toFixed(2)}px)`;
      });
    };

    /** 光标离开窗口或跟随停用时回到正视位置。 */
    const reset = () => {
      window.cancelAnimationFrame(frame);
      frame = 0;
      eyes.style.removeProperty("transform");
    };

    /** 只在光标离开整个页面时复位，跨越页面内元素时保持连续。 */
    function leave(event: PointerEvent) {
      if (event.pointerType === "mouse" && event.relatedTarget === null) reset();
    }

    /** 折叠栏消失或环境不再支持跟随时，移除全局监听。 */
    function stopTracking() {
      if (!tracking) return;
      tracking = false;
      window.removeEventListener("pointermove", track);
      window.removeEventListener("pointerout", leave);
      window.removeEventListener("blur", reset);
      reset();
    }

    /** 随屏幕宽度、指针能力和系统动态效果偏好切换跟随。 */
    function syncTracking() {
      if (!canTrack.matches) {
        stopTracking();
      } else if (!tracking) {
        tracking = true;
        window.addEventListener("pointermove", track, { passive: true });
        window.addEventListener("pointerout", leave, { passive: true });
        window.addEventListener("blur", reset);
      }
    }

    syncTracking();
    canTrack.addEventListener("change", syncTracking);
    return () => {
      canTrack.removeEventListener("change", syncTracking);
      stopTracking();
    };
  }, [mirrored]);

  const tilt = "rotate(17 202 324)";
  const portraitTransform = mirrored ? `translate(512 0) scale(-1 1) ${tilt}` : tilt;
  const face = "M -45 333 C -44 268 -18 224 21 202 C 45 195 62 180 77 164 L 164 207 Q 182 217 201 207 L 304 158 C 323 178 345 193 371 204 C 412 240 428 284 427 341 C 426 463 337 539 197 550 C 57 561 -52 486 -45 333 Z";

  return (
    <svg
      ref={iconRef}
      className="editor-pane-rail-bot"
      viewBox="0 0 512 512"
      width="40"
      height="40"
      aria-hidden="true"
    >
      <defs>
        <clipPath id={clipId}>
          <path d={face} />
        </clipPath>
      </defs>
      <rect width="512" height="512" fill="#0F172A" />
      {/* 保留品牌图标的蓝紫折页、纸白圆脸和右侧翻页轮廓。 */}
      <g transform={portraitTransform}>
        <path fill="#8B5CF6" d="M 397 247 L 456 226 Q 475 219 475 240 L 475 345 Q 475 363 460 371 L 410 400 Z" />
        <path fill="#D4DBFA" d="M 402 250 L 452 230 Q 466 224 466 241 L 466 336 Q 466 351 452 359 L 414 381 Z" />
        <path fill="#B6C4F2" d="M 466 325 V 337 Q 466 352 452 359 L 414 381 L 414 366 Z" />
        <path fill="#4F6EE5" d="M -66 327 C -63 258 -38 210 -3 176 L 9 115 C 14 86 34 78 57 90 L 178 148 Q 186 152 195 148 L 316 89 C 340 77 360 86 365 112 L 379 177 C 433 219 455 278 454 342 C 452 478 348 563 195 575 C 34 587 -74 495 -66 327 Z" />
        <path fill="#8B5CF6" d="M -66 327 C -63 258 -38 210 -3 176 L 9 115 C 14 86 34 78 57 90 L 178 148 Q 187 152 195 148 L 234 191 L 201 219 C 187 230 174 226 159 219 L 79 170 C 62 207 11 231 -19 257 C -43 279 -56 303 -66 327 Z" />
        <path fill="#435ED0" d="M 413 239 C 441 271 454 306 454 342 C 452 478 348 563 195 575 C 34 587 -74 495 -66 327 C -49 473 41 543 195 542 C 326 541 415 459 429 350 C 435 305 429 270 413 239 Z" />
        <path fill="#F1F3FF" d={face} />
        <path clipPath={`url(#${clipId})`} fill="#E5E9FA" d="M -60 395 C -7 469 82 512 192 512 C 312 512 398 456 437 389 V 576 H -60 Z" />
        <g fill="#DCCCE8">
          <ellipse cx="78" cy="391" rx="24" ry="10" />
          <ellipse cx="315" cy="391" rx="24" ry="10" />
        </g>
      </g>
      {/* 只镜像和旋转里层图形，外层平移不会反转鼠标跟随方向。 */}
      <g ref={eyesRef} className="editor-pane-rail-eyes">
        <g transform={portraitTransform} fill="#10121D">
          <rect x="105" y="259" width="42" height="114" rx="21" />
          <rect x="246" y="259" width="42" height="114" rx="21" />
        </g>
      </g>
    </svg>
  );
}
