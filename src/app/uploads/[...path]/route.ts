import { NextRequest, NextResponse } from "next/server";
import { open } from "fs/promises";
import path from "path";
import { getUploadDir } from "@/lib/upload-dir";

// 上传图片的静态服务（standalone 模式下 public/ 是构建时快照，
// 运行时上传的文件必须由动态路由提供，否则重启/更新后 404）
const CONTENT_TYPES: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  bmp: "image/bmp",
};

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ path: string[] }> }
) {
  const { path: segments } = await params;
  const uploadDir = path.resolve(getUploadDir());
  const filePath = path.resolve(uploadDir, ...segments);

  // 防路径穿越：解析后的绝对路径必须仍位于上传目录内
  if (filePath !== uploadDir && !filePath.startsWith(uploadDir + path.sep)) {
    return NextResponse.json({ error: "非法路径" }, { status: 400 });
  }

  const ext = path.extname(filePath).slice(1).toLowerCase();
  const contentType = CONTENT_TYPES[ext];
  if (!contentType) {
    return NextResponse.json({ error: "不支持的文件类型" }, { status: 400 });
  }

  const file = await open(filePath, "r").catch(() => null);
  if (!file) return NextResponse.json({ error: "文件不存在" }, { status: 404 });
  try {
    const stat = await file.stat();
    if (!stat.isFile()) {
      await file.close();
      return NextResponse.json({ error: "文件不存在" }, { status: 404 });
    }
    if (new URL(req.url).searchParams.get("thumb") === "1" && ["jpg", "png", "webp"].includes(ext)) {
      const preview = await import("@/lib/thumbnail")
        .then(({ thumbnail }) => thumbnail(filePath, stat.size))
        .catch(() => null);
      if (preview) {
        await file.close();
        return new NextResponse(new Uint8Array(preview), {
          headers: {
            "Content-Type": "image/webp",
            "Content-Length": String(preview.length),
            "Cache-Control": "public, max-age=31536000, immutable",
            "X-Content-Type-Options": "nosniff",
          },
        });
      }
    }
    // Node 24 按下游需求读取，流完成或取消时关闭文件。
    // @types/node 和 DOM 对同一 Web Stream 的异步迭代器声明不同。
    const body = file.readableWebStream({ autoClose: true }) as ReadableStream<Uint8Array>;
    return new NextResponse(body, {
      headers: {
        "Content-Type": contentType,
        "Content-Length": String(stat.size),
        // 文件名为 UUID 永不复用，可安全长缓存
        "Cache-Control": "public, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    await file.close();
    return NextResponse.json({ error: "文件不存在" }, { status: 404 });
  }
}
