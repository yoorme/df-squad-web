"use client";

import { useSearchParams } from "next/navigation";
import useSWR from "swr";
import { MaterialIcon } from "@/components/icons/MaterialIcon";
import { SegmentedFilter } from "@/components/ui/SegmentedFilter";
import { Empty, ErrorState, SkeletonList } from "@/components/ui/StateView";
import { fetcher } from "@/lib/fetcher";
import { navigatePolls, pollPageNumber, pollSource } from "@/lib/poll-navigation";
import type { PollSummary } from "@/types/polls";
import { PollCard } from "./PollCard";

type Filter = "false" | "true" | "archived";

// 仅时间统计视图：进行中/已结束筛选与分页；管理员额外可见「已归档」。
export function PollFeed({ isAdmin }: { isAdmin: boolean }) {
  const filters: { value: Filter; label: string }[] = isAdmin
    ? [{ value: "false", label: "进行中" }, { value: "true", label: "已结束" }, { value: "archived", label: "已归档" }]
    : [{ value: "false", label: "进行中" }, { value: "true", label: "已结束" }];
  const params = useSearchParams();
  const filter = filters.find(f => f.value === params.get("pollStatus"))?.value ?? "false";
  const page = pollPageNumber(params.get("pollPage"));
  const source = pollSource(params, "polls");
  const key = filter === "archived"
    ? `/api/events/polls?archived=true&page=${page}`
    : `/api/events/polls?closed=${filter}&page=${page}`;
  const { data, error, mutate } = useSWR<{ items: PollSummary[]; hasNext: boolean }>(
    key, fetcher, { refreshInterval: filter === "false" ? 30000 : 0 },
  );

  return (
    <>
      <div className="match-tools">
        <SegmentedFilter options={filters} value={filter} ariaLabel="投票状态"
          onChange={value => navigatePolls(1, value)}/>
      </div>
      {error && !data ? (
        <ErrorState message={error.message} onRetry={() => mutate()}/>
      ) : !data ? (
        <SkeletonList count={3}/>
      ) : !data.items.length ? (
        <Empty icon={<MaterialIcon name="schedule" size={36}/>}
          text={page > 1 ? "本页暂无统计"
            : filter === "archived" ? "暂无已归档的时间统计"
            : filter === "true" ? "暂无已结束的时间统计" : "暂无进行中的时间统计"}/>
      ) : (
        <div className="md-stagger" key={filter} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {data.items.map(poll => <PollCard key={poll.id} poll={poll} source={source}/>)}
        </div>
      )}
      {(page > 1 || data?.hasNext) && (
        <nav className="md-pager" aria-label="时间统计翻页">
          <button className="md-btn md-btn-outlined" disabled={page === 1}
            onClick={() => navigatePolls(page - 1, filter)}>上一页</button>
          <span aria-current="page">第 {page} 页</span>
          <button className="md-btn" disabled={!data?.hasNext}
            onClick={() => navigatePolls(page + 1, filter)}>下一页</button>
        </nav>
      )}
    </>
  );
}
