import { CommunityAdmin } from "@/components/business/admin/community";
import { notFound, redirect } from "next/navigation";
import { AdminList } from "@/components/business/admin/lists";
import { SystemConfigPage } from "@/components/business/admin/configuration";
import { ContentEditor } from "@/components/business/admin/content-editor";
import { TemplateDictionaryAdmin } from "@/components/business/admin/template-dictionary";

export const metadata = {
  title: "平台管理",
  robots: { index: false, follow: false },
};
/** 分发后台页面，旧版式编辑链接统一进入模板列表。 */
export default async function Page({
  params,
}: {
  params: Promise<{ segments: string[] }>;
}) {
  const { segments } = await params;
  const [module, id, subpage] = segments;
  // 通用字典使用平台设置入口，旧模板字典路径继续兼容历史链接。
  if (
    ((module === "settings" && id === "dictionary" && segments.length === 2) ||
      (module === "templates" && id === "settings" && subpage === "dictionary" && segments.length === 3))
  )
    return <TemplateDictionaryAdmin />;
  if (module === "dictionary" && segments.length === 1)
    return <TemplateDictionaryAdmin />;
  if (module === "templates" && id === "layouts" && segments.length === 3)
    redirect("/admin/templates");
  if (segments.length > 2) notFound();
  if (module === "themes") redirect("/admin/templates");
  if (module === "login" && segments.length === 1) return null;
  if (module === "templates" && id)
    return <ContentEditor key={id} id={id} />;
  if (module === "community" && !id) return <CommunityAdmin />;
  if (id) notFound();
  if (
    module === "users" ||
    module === "orders" ||
    module === "audit" ||
    module === "templates"
  )
    return <AdminList kind={module} />;
  // 旧入口转到对应标签，兼容已保存的链接。
  if (module === "ai") redirect("/admin/settings");
  if (module === "billing") redirect("/admin/settings?tab=billing");
  if (module === "settings") return <SystemConfigPage />;
  notFound();
}
