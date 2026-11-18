import { publishedThemes } from "@/server/services/templates/themes";
export const dynamic = "force-dynamic";
export async function GET() {
  try {
    return Response.json(await publishedThemes(), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch {
    return Response.json({ message: "主题服务暂不可用" }, { status: 503 });
  }
}
