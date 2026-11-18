import { LitElement, css, svg } from "lit";

/** 独立于框架的钱包头像，通过 seed 属性或 HTML 特性接收生成种子。 */
export class MogeWalletAvatar extends LitElement {
  static properties = { seed: { type: String } };

  /** 头像生成种子；使用 declare 避免类字段覆盖 Lit 的响应式访问器。 */
  declare seed: string;

  constructor() {
    super();
    this.seed = "";
  }

  static styles = css`
    :host {
      display: inline-block;
      width: 100%;
      height: 100%;
      overflow: hidden;
      border-radius: var(--wallet-avatar-radius, 50%);
      background: var(--wallet-avatar-background, #f3f1fa);
    }
    svg {
      display: block;
      width: 100%;
      height: 100%;
    }
  `;

  render() {
    const seed = this.seed.startsWith("0x") ? this.seed.slice(-12) : this.seed;
    let hash = 2166136261;
    for (const character of seed) {
      hash ^= character.charCodeAt(0);
      hash = Math.imul(hash, 16777619);
    }
    const color = `hsl(${(hash >>> 0) % 360} 58% 48%)`;
    return svg`
      <svg part="image" viewBox="0 0 7 7" role="img" aria-label="钱包头像">
        <rect width="7" height="7" fill="var(--wallet-avatar-background, #f3f1fa)" />
        ${Array.from({ length: 15 }, (_, index) => {
          if (!((hash >>> (index % 24)) & 1)) return null;
          const x = index % 3;
          const y = Math.floor(index / 3);
          return svg`
            <rect x=${x + 1} y=${y + 1} width="1" height="1" fill=${color} />
            ${x < 2 ? svg`<rect x=${5 - x} y=${y + 1} width="1" height="1" fill=${color} />` : null}
          `;
        })}
      </svg>
    `;
  }
}

if (
  typeof customElements !== "undefined" &&
  !customElements.get("moge-wallet-avatar")
) {
  customElements.define("moge-wallet-avatar", MogeWalletAvatar);
}
