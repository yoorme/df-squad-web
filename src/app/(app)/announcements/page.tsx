"use client";

import { ViewTransition } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useSession } from "next-auth/react";
import useSWR from "swr";
import { withPageCache } from "@/components/ui/PageCache";
import { usePagedList } from "@/components/ui/ListPaging";
import { formatDateTime } from "@/lib/constants";
import { fetcher } from "@/lib/fetcher";
import { navigatePolls, pollPageNumber, pollSource } from "@/lib/poll-navigation";
import { SkeletonList, ErrorState, Empty } from "@/components/ui/StateView";
import { PageHeader } from "@/components/ui/PageHeader";
import { SegmentedFilter } from "@/components/ui/SegmentedFilter";
import { MaterialIcon } from "@/components/icons/MaterialIcon";
import { PollCard } from "@/components/events/PollCard";
import { PollFeed } from "@/components/events/PollFeed";
import type { PollSummary } from "@/types/polls";

interface AnnouncementListItem {
  id: string;
  title: string;
  author: { username: string; nickname: string };
  createdAt: string;
  updatedAt: string;
  isArchived: boolean;
  isRead: boolean;
  commentCount: number;
}

type StatusFilter = "normal" | "archived" | "all";

const FILTERS = [
  { value: "normal" as const, label: "正常" },
  { value: "archived" as const, label: "已归档" },
  { value: "all" as const, label: "全部" },
];

// 公告页默认把公告与进行中的时间统计放在同一列表中（时间统计用相同卡片接在公告下）；
// 页内筛选只更新查询参数，保留同页的 SWR 缓存。
export default withPageCache(AnnouncementsPage);

function AnnouncementsPage() {
  const { data: session, status } = useSession();
  const isAdmin = session?.user?.role === "ADMIN";
  const search = useSearchParams();
  const onlyPolls = search.get("polls") === "1";
  const { data, error, isLoading, mutate, filter, setFilter, pager } =
    usePagedList<AnnouncementListItem, StatusFilter>(
      onlyPolls || status === "loading" ? null : "/api/announcements", isAdmin ? FILTERS : FILTERS.slice(0, 1));
  const items = data?.items;
  const source = search.toString();

  const pollPage = pollPageNumber(search.get("mixedPage"));
  const pollLinks = pollSource(search, onlyPolls ? "polls" : "announcements");
  const showPolls = !onlyPolls && filter !== "archived" && status !== "loading";
  const polls = useSWR<{ items: PollSummary[]; hasNext: boolean }>(
    showPolls ? "/api/events/polls?closed=false&page=" + pollPage : null, fetcher,
    { refreshInterval: 30000 },
  );
  const pollItems = polls.data?.items ?? [];
  const pollsPending = showPolls && !polls.data && !polls.error;

  function togglePolls() {
    const params = new URLSearchParams(search.toString());
    if (onlyPolls) params.delete("polls");
    else params.set("polls", "1");
    window.history.replaceState(null, "", "/announcements" + (params.size ? "?" + params : ""));
    window.scrollTo(0, 0);
  }

  const toggle = (
    <button type="button" className={onlyPolls ? "md-btn md-btn-filled" : "md-btn md-btn-outlined"}
      aria-pressed={onlyPolls} title={onlyPolls ? "恢复显示公告和时间统计" : "仅显示时间统计"}
      onClick={togglePolls}>
      <MaterialIcon name="schedule" size={19}/>仅显示时间统计
    </button>
  );

  const emptyAnnouncements = !isLoading && !error && (!items || items.length === 0);
  const showEmpty = emptyAnnouncements && !pollsPending && !polls.error && pollItems.length === 0;
  const canPublish = isAdmin && (onlyPolls
    ? !["true", "archived"].includes(search.get("pollStatus") ?? "")
    : filter !== "archived");

  return (
    <div className="md-feed md-announcement-feed">
      <PageHeader
        title="战队公告"
        actions={<>
          {toggle}
          {!onlyPolls && isAdmin && (
            <SegmentedFilter
              options={FILTERS}
              value={filter}
              onChange={setFilter}
              ariaLabel="公告筛选"
            />
          )}
        </>}
      />
      {canPublish && (
        <div className="announcement-actions">
          {!onlyPolls && (
            <Link href="/admin/announcements/new?from=announcements" className="md-fab md-fab-extended" transitionTypes={["nav-forward"]}>
              <MaterialIcon name="add" size={22}/>发布公告
            </Link>
          )}
          <Link href={"/events/polls/new?" + pollLinks} className="md-fab md-fab-extended" transitionTypes={["nav-forward"]}>
            <MaterialIcon name="add" size={22}/>发布时间统计
          </Link>
        </div>
      )}

      {status === "loading" ? <SkeletonList count={3}/> : onlyPolls ? <PollFeed isAdmin={isAdmin}/> : (
        <>
          {isLoading && !items ? (
            pollItems.length === 0 ? <SkeletonList count={4} /> : null
          ) : error && !items ? (
            <ErrorState message={error.message || "加载失败"} onRetry={() => mutate()} />
          ) : items && items.length > 0 ? (
            <div className="md-stagger" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              {items.map((item) => (
                <Link
                  key={item.id}
                  href={`/announcements/${item.id}${source ? "?"+source : ""}`}
                  className="md-card md-feed-card md-announcement"
                  prefetch={false}
                  transitionTypes={["nav-forward"]}
                >
                  <span className="md-feed-icon" data-unread={!item.isRead}>
                    <MaterialIcon name={item.isArchived ? "archive" : "campaign"} />
                  </span>
                  <div>
                    <div className="md-feed-row">
                      {!item.isRead && <span className="md-status is-new">未读</span>}
                      {item.isArchived && <span className="md-status">已归档</span>}
                      <time dateTime={item.createdAt}>{formatDateTime(item.createdAt)}</time>
                      {item.updatedAt !== item.createdAt && <span>已更新</span>}
                    </div>
                    <ViewTransition name={`announcement-title-${item.id}`} share="md-shared-morph">
                      <h2 className="md-typescale-title-medium">{item.title}</h2>
                    </ViewTransition>
                    <p className="md-feed-meta">
                      {item.author.nickname || item.author.username}
                      <MaterialIcon name="chat" size={15}/> {item.commentCount} 条留言
                    </p>
                  </div>
                  <MaterialIcon name="keyboard_arrow_right" size={20} />
                </Link>
              ))}
            </div>
          ) : showEmpty ? (
            <Empty icon={<MaterialIcon name="campaign" size={36} />} text={filter === "archived" ? "暂无已归档公告" : "暂无公告"} />
          ) : pollsPending ? (
            <SkeletonList count={2} />
          ) : null}

          {pager}

          {polls.error && !polls.data ? (
            <ErrorState message={polls.error.message || "时间统计加载失败"} onRetry={() => polls.mutate()} />
          ) : pollItems.length > 0 ? (
            <div id="polls" className="md-stagger" key={pollPage}
              style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              {pollItems.map(poll => <PollCard key={poll.id} poll={poll} source={pollLinks}/>)}
            </div>
          ) : null}
          {showPolls && (pollPage > 1 || polls.data?.hasNext) && (
            <nav className="md-pager" aria-label="时间统计翻页">
              <button className="md-btn md-btn-outlined" disabled={pollPage === 1}
                onClick={() => navigatePolls(pollPage - 1)}>上一页</button>
              <span aria-current="page">第 {pollPage} 页</span>
              <button className="md-btn" disabled={!polls.data?.hasNext}
                onClick={() => navigatePolls(pollPage + 1)}>下一页</button>
            </nav>
          )}
        </>
      )}
    </div>
  );
}
