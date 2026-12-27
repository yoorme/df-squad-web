"use client";

import { useSyncExternalStore } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { EventCard } from "@/components/events/Match";
import { Calendar } from "@/components/events/Calendar";
import { withPageCache } from "@/components/ui/PageCache";
import { usePagedList } from "@/components/ui/ListPaging";
import { SkeletonList, ErrorState, Empty } from "@/components/ui/StateView";
import { SegmentedFilter } from "@/components/ui/SegmentedFilter";
import { SectionBanner } from "@/components/ui/SectionBanner";
import { MaterialIcon } from "@/components/icons/MaterialIcon";
import type { EventSummary } from "@/types";
import styles from "./polls/polls.module.css";

const FILTERS = [
  { value: "UPCOMING", label: "即将进行" },
  { value: "ARCHIVED", label: "已结束" },
  { value: "ALL", label: "全部" },
] as const;
type Filter = typeof FILTERS[number]["value"];

export default withPageCache(EventsRoute);

const wide = "(min-width: 1010px)";
function watchWidth(callback: () => void) {
  const mq = window.matchMedia(wide);
  mq.addEventListener("change", callback);
  return () => mq.removeEventListener("change", callback);
}

function EventsRoute() {
  const params = useSearchParams();
  const calendar = params.get("view") === "calendar";
  const expanded = useSyncExternalStore(watchWidth, () => matchMedia(wide).matches, () => false);
  return (
    <div className={calendar ? "md-feed active-month" : "md-feed"}>
      <SectionBanner title="战队赛事" subtitle="全面战场 · 胜者为王"/>
      <div className={`schedule-layout${calendar ? " show-calendar" : ""}`}>
        {!calendar && <EventList />}
        {(expanded || calendar) && <Calendar active={calendar}/>}
      </div>
    </div>
  );
}

function EventList() {
  const { data, error, isLoading, mutate, filter, setFilter, pager } =
    usePagedList<EventSummary, Filter>("/api/events", FILTERS, true, true);
  const source = useSearchParams().toString();
  const events = data?.items;
  return (
    <section className="match-list" aria-label="赛事列表">
      <div className="match-tools">
        <SegmentedFilter options={FILTERS} value={filter} onChange={setFilter} ariaLabel="赛事筛选" />
        <div className={styles.shortcuts}>
          <Link href="/events?view=calendar" className="md-btn md-btn-text calendar-launch" transitionTypes={["nav-forward"]}>
            <MaterialIcon name="calendar" size={19}/>日历
          </Link>
        </div>
      </div>
      {isLoading && !events ? (
        <SkeletonList count={3} />
      ) : error && !events ? (
        <ErrorState message={error.message || "加载失败"} onRetry={() => mutate()} />
      ) : !events?.length ? (
        <Empty icon={<MaterialIcon name="emoji_events" size={36} />} text={filter === "ARCHIVED" ? "暂无已结束赛事" : filter === "UPCOMING" ? "暂无即将进行的赛事" : "暂无赛事"}>
          {filter === "UPCOMING" && <button className="md-btn" onClick={() => setFilter("ALL")}>查看全部赛事</button>}
        </Empty>
      ) : (
        <div className="md-stagger match-stack" key={filter}>
          {events.map(e => <EventCard key={e.id} event={e} source={source}/>)}
        </div>
      )}
      {pager}
    </section>
  );
}
