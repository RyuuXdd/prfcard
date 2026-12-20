import { NextResponse } from "next/server";
import { getObjectStorage } from "@/infrastructure/storage/storage.factory";

export async function GET(
  _request: Request,
  context: { params: Promise<{ key: string[] }> },
) {
  const { key: segments } = await context.params;
  if (
    !segments ||
    segments.length === 0 ||
    segments[0] !== "cards" ||
    segments.some((part) => part.includes("..") || part.includes("\\"))
  ) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const storageKey = segments.join("/");
  const stored = await getObjectStorage().get(storageKey, {
    visibility: "public",
  });
  if (!stored) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  return new NextResponse(new Uint8Array(stored.body), {
    status: 200,
    headers: {
      "Content-Type": stored.contentType,
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
