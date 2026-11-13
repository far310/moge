import { Header, Footer } from "@/components/shell";
import Link from "next/link";
import {
  ArrowUpRight,
  ShieldCheck,
  Code2,
  Download,
  History,
} from "lucide-react";
export const metadata = { title: "使用指南" };
export default function Page() {
  return (
    <>
      <Header />
      <main className="help-page">
        <div className="eyebrow">A LITTLE HELP, A BETTER START</div>
        <h1>把时间留给内容。</h1>
        <p className="help-lead">几个小提示，帮助你更轻松地完成一份好简历。</p>
        <div className="help-grid">
          <section>
            <h2>
              <Code2 /> 01 · 自由编辑
            </h2>
            <p>
              在工作台新建简历，或从模板开始。Markdown
              和可视化模式编辑同一份内容；在右侧实时查看排版。
            </p>
            <pre>
              {
                "# 姓名\n求职意向\n\n## 工作经历\n### 公司 · 职位\n- 负责的事情与 **量化成果**\n\n[个人网站](https://example.com)\n==突出显示== 与 ++下划线++"
              }
            </pre>
            <p>
              可视化工具栏支持标题、列表、链接、图片、表格等。左右布局可以在源码中使用：
            </p>
            <pre>
              {
                "::: left\n**公司名称 · 职位**\n:::\n::: right\n2022.07 — 至今\n:::"
              }
            </pre>
          </section>
          <section>
            <h2>
              <ShieldCheck /> 02 · 本地保存与备份
            </h2>
            <p>
              每次修改自动保存到当前浏览器的
              localStorage。无需账号，也不会上传简历内容到服务器。
            </p>
            <p>
              不同浏览器、不同设备及无痕窗口不会自动同步。清除网站数据会移除简历。请定期通过“下载完整备份”保存
              JSON 文件，在工作台重新导入即可恢复。
            </p>
            <p>
              导入备份会合并简历；遇到相同 ID
              会创建新的副本，不会覆盖原有简历。插入外部图片时，浏览器会向图片所在网站发起请求。
            </p>
            <h2>
              <History /> 03 · 版本与恢复
            </h2>
            <p>
              点击“保存版本”或按 ⌘ / Ctrl + S 保留当前状态；停止修改 15
              秒后也会生成自动快照。每份简历保留最近 30 个不同版本。
            </p>
            <p>
              恢复、导入、切换编辑模式与批量纠错前会保存备份。删除简历会同时删除其历史版本，请先下载完整备份。
            </p>
          </section>
          <section>
            <h2>
              <Download /> 04 · 排版与导出
            </h2>
            <p>
              主题只改变版式，不替换简历内容。排版栏支持颜色、字体、字号、行距、留白和本地证件照。插件栏可按需显示工具。
            </p>
            <p>
              “智能一页”通过降低字号压缩排版，最多缩小
              25%。内容过多时保留可读字号并分页，建议优先精简内容。
            </p>
            <p>
              下载 PDF 为保持版式的高清图片
              PDF，长内容会分页并尽量避开文字行。若需要可选中文字的
              PDF，使用“浏览器打印”，选择“另存为 PDF”、A4、无页眉页脚。
            </p>
            <p>
              长图为 PNG；Markdown 导出保留源码。JSON
              备份还包括主题、照片、历史版本。外链图片可能因跨域限制阻止导出，建议使用本地证件照或
              data URL 图片。
            </p>
          </section>
          <section>
            <h2>05 · 内容与扩展边界</h2>
            <p>
              首版包含 12 个原创岗位示例、8
              个主题。规则纠错基于常见错字和技术名词表，不是
              AI，也不保证找出所有错误。AI
              翻译、云同步、支付和公开分享尚未接入。
            </p>
            <p>
              支持常用 Markdown、表格、图片、左右布局、icon:
              图标、高亮和下划线。自定义 HTML 以源码展示，不执行脚本。普通 CSS
              选择器可在插件中启用，自动限定在简历内。
            </p>
            <p>
              可视化编辑会规范化 Markdown 的空格和标记写法。对于复杂或特殊
              Markdown，建议保留原文件，并优先使用源码模式。
            </p>
            <Link href="/resumes" className="primary-btn">
              去写下你的下一站 <ArrowUpRight size={16} />
            </Link>
          </section>
        </div>
      </main>
      <Footer />
    </>
  );
}
