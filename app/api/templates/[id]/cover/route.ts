import { getPublishedTemplateCover } from "@/server/services/templates/template-cover";

/** 根据模板标识和封面版本返回已发布的 JPEG。 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const version = new URL(request.url).searchParams.get("v") ?? "";
  try {
    const image = await getPublishedTemplateCover(id, version);
    if (!image) return new Response(null, { status: 404 });
    return new Response(new Uint8Array(image), {
      headers: {
        "Content-Type": "image/jpeg",
        "Cache-Control": "public, max-age=300",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return new Response(null, { status: 503 });
  }
}
