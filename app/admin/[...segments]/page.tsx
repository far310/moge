import { CommunityAdmin } from "@/components/business/admin/community";
import { notFound } from "next/navigation";
import { AdminList } from "@/components/business/admin/lists";
import { ConfigEditor, Releases } from "@/components/business/admin/configuration";
import { ContentEditor } from "@/components/business/admin/content-editor";
export const metadata = {
  title: "平台管理",
  robots: { index: false, follow: false },
};
export default async function Page({
  params,
}: {
  params: Promise<{ segments: string[] }>;
}) {
  const { segments } = await params;
  const [module, id] = segments;
  if (segments.length > 2) notFound();
  if (module === "login" && segments.length === 1) return null;
  if (["users", "orders", "audit", "templates", "themes"].includes(module)) {
    if (id) {
      if (module !== "templates" && module !== "themes") notFound();
      return <ContentEditor kind={module} id={id} />;
    }
    return (
      <AdminList
        kind={module as "users" | "orders" | "audit" | "templates" | "themes"}
      />
    );
  }
  if (module === "community" && !id) return <CommunityAdmin/>;
  if (id) notFound();
  if (module === "ai" || module === "billing")
    return <ConfigEditor section={module} />;
  if (module === "releases") return <Releases />;
  notFound();
}
