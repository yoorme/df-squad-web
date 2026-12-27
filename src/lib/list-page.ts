import { ApiError } from "./api";

const PAGE_SIZE = 20;

// 网页和新版 App 按需传 page。旧版 App 与通知轮询仍需要完整数组。
export function listPage(params: URLSearchParams) {
  const raw = params.get("page");
  if (raw === null) return null;
  if (!/^[1-9]\d{0,5}$/.test(raw)) throw new ApiError("无效的页码");
  return { skip: (Number(raw) - 1) * PAGE_SIZE, take: PAGE_SIZE + 1 };
}

// 多查一条判断是否还有下一页，避免额外 COUNT。
export function pageResult<T>(rows: T[]) {
  return { items: rows.slice(0, PAGE_SIZE), hasNext: rows.length > PAGE_SIZE };
}
