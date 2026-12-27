import { ApiError } from "./api";

export async function readJsonObject(req: Request, maxBytes = 32 * 1024): Promise<Record<string, unknown>> {
  if (req.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    throw new ApiError("请使用 JSON 提交", 415);
  }
  if (Number(req.headers.get("content-length")) > maxBytes) throw new ApiError("提交内容过大", 413);
  // 分块传输没有可靠的 Content-Length。先限制流的实际大小，避免一次性解析任意大的 JSON。
  if (!req.body) throw new ApiError("请求格式错误");
  const reader = req.body.getReader();
  const decoder = new TextDecoder();
  let bytes = 0;
  let source = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maxBytes) {
        void reader.cancel().catch(() => {});
        throw new ApiError("提交内容过大", 413);
      }
      source += decoder.decode(value, { stream: true });
    }
  } finally {
    reader.releaseLock();
  }
  let body;
  try {
    body = JSON.parse(source + decoder.decode());
  } catch {
    throw new ApiError("请求格式错误");
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new ApiError("请求格式错误");
  return body;
}
