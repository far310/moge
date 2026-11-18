import { publishedTemplates } from "@/server/services/templates/templates";
export const dynamic = "force-dynamic";
export async function GET() {
  try {
    return Response.json(await publishedTemplates(), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch {
    return Response.json({ message: "模板服务暂不可用" }, { status: 503 });
  }
}
