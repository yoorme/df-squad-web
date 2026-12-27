"use client";

import type { ComponentType } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { SWRConfig } from "swr";

const cache = { provider: () => new Map() };

// 切换详情或页码时释放上一页的 SWR 缓存。同页各筛选仍可复用，避免翻页后全局缓存不断增长。
export function withPageCache(Page: ComponentType) {
  return function CachedPage() {
    const path = usePathname();
    const params = useSearchParams();
    return (
      <SWRConfig key={path + ":" + (params.get("page") ?? "1")} value={cache}>
        <Page />
      </SWRConfig>
    );
  };
}
