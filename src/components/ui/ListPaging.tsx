"use client";

import { useSearchParams } from "next/navigation";
import useSWR from "swr";
import { fetcher } from "@/lib/fetcher";

function navigate(status: string, page: number) {
  const url = new URL(window.location.href);
  url.searchParams.set("status", status);
  url.searchParams.set("page", String(page));
  window.history.replaceState(null, "", url);
  window.scrollTo(0, 0);
}

export function usePagedList<T, S extends string>(
  path: string | null,
  options: readonly { value: S }[],
  pollEvents = false,
  nearestFirst = false,
) {
  const params = useSearchParams();
  const raw = params.get("page") ?? "";
  const page = /^[1-9]\d{0,5}$/.test(raw) ? Number(raw) : 1;
  const filter = options.find(o => o.value === params.get("status"))?.value ?? options[0].value;
  const result = useSWR<{ items: T[]; hasNext: boolean }>(
    path ? `${path}?status=${filter}&page=${page}${nearestFirst && filter === "UPCOMING" ? "&order=soonest" : ""}` : null, fetcher,
    { refreshInterval: pollEvents && filter !== "ARCHIVED" ? 30000 : 0 },
  );
  const hasNext = result.data?.hasNext === true;
  const pager = (page > 1 || hasNext) && (
    <nav className="md-pager" aria-label="列表翻页">
      <button className="md-btn md-btn-outlined" disabled={page === 1}
        onClick={() => navigate(filter, page - 1)}>上一页</button>
      <span aria-current="page">第 {page} 页</span>
      <button className="md-btn" disabled={!hasNext}
        onClick={() => navigate(filter, page + 1)}>下一页</button>
    </nav>
  );
  return { ...result, filter, setFilter: (value: S) => navigate(value, 1), pager };
}
