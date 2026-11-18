# 原生 Web Components

`wallet-avatar.ts` 使用 Lit 注册 `<moge-wallet-avatar>`，通过 `seed` attribute / property 响应式生成钱包头像，不依赖 React。头像绘制沿用原有算法。

```html
<moge-wallet-avatar seed="0x1234" style="width:32px;height:32px"></moge-wallet-avatar>
```

组件使用 Shadow DOM 隔离样式，通过 `--wallet-avatar-background`、`--wallet-avatar-radius` 和 `::part(image)` 定制外观。独立使用时应由调用方提供可访问名称。

React 页面使用[钱包头像封装](../common/identity/wallet-avatar.tsx)，它保留 `seed` / `size`，支持 `className`，提供可访问名称并预留头像尺寸。内部通过 `@lit/react` 桥接和 `next/dynamic` 的客户端加载接入，避免在服务端注册浏览器元素。

通用 React 控件直接从 `cn` 导入 `cn`，用于条件类名与 Tailwind 冲突合并。调用方的 `className` 放在最后，使其可以覆盖默认工具类；不再另写一份 `clsx` + `tailwind-merge` 封装。
