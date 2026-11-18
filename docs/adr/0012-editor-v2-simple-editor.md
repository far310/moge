# V2 可视化编辑器使用 Tiptap Simple Editor Template

`/editor-v2/[id]` 的可视化模式使用 Tiptap 官方组件注册表提供的 Simple Editor Template，适配入口为 `components/business/editor/v2/template/simple-editor.tsx`。工具栏、标题与列表菜单、撤销重做和文本格式控件来自官方模板。组件源码可从 `https://template.tiptap.dev/api/registry/components/simple-editor` 及其列出的依赖追溯。

模板接收简历编辑器提供的 Tiptap 实例。Markdown、可视化正文、预览和保存使用同一份简历数据。工具栏保留可用 Markdown 表达的格式，并接入项目已有的链接、图片、表格及双栏命令。`@radix-ui/react-dropdown-menu` 提供标题和列表菜单，`@floating-ui/react` 定位模板按钮的提示浮层。
