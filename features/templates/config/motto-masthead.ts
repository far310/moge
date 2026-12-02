/** 绘制座右铭页眉左侧的字标、分隔线和提包人物。格言在相邻的原生引用块中排版。 */
export function createMottoMasthead(english: boolean) {
  // 中文四字使用圆角单线字形，英文版使用同一笔画语言，不依赖设备字体。
  const marks = english
    ? "M14 43V15h10q13 0 13 8t-13 8H14m11 0 13 12m8 0V15h19m-19 14h16m-16 14h19m8-3q4 4 11 4 9 0 9-7 0-5-9-8t-9-8q0-7 9-7 5 0 9 3m9-2v18q0 11 11 11t11-11V15m9 28V15l12 16 12-16v28m9 0V15h19m-19 14h16m-16 14h19"
    : "M10 28l9-13q2-3 6-3h12q4 0 6 3l7 10M32 29v23q0 5 5 5h14m14-15q15-16 17-31m-2 10 18 21m9-22h17m-12-6 2-4m3 11v4m10-5h17m-12-6 2-4m3 11v4m-29 5v15m7-15h20q5 0 5 5v9h-10m-15-9h13v9h-13zm42 9V18q0-6 6-6h22m-19 13h16q4 0 4 4v23q0 5-5 5h-10m-1-37-4 23";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 260 65">
    <path d="${marks}" fill="none" stroke="#181818" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M197 8v49" stroke="#181818" stroke-width="1.4"/>
    <text x="109" y="61" fill="#181818" font-family="sans-serif" font-size="8" text-anchor="middle" letter-spacing="1.4">Personal resume</text>
    <g fill="#181818">
      <circle cx="224" cy="16" r="4.1"/>
      <path d="m222 23-10 12 3 3 7-7-2 10-9 14h6l9-12 8 12h6l-12-17 1-9 8 5 2-4-10-6q-4-4-7-1zM210 35l8 6-6 8-8-6zM253 23l7-5v10z"/>
    </g>
  </svg>`;
}
