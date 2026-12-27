"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import useSWR, { SWRConfig } from "swr";
import { fetcher } from "@/lib/fetcher";
import { formatDateTime } from "@/lib/constants";
import type { EventSummary, AnnouncementSummary } from "@/types";
import { MaterialIcon } from "@/components/icons/MaterialIcon";
import { Empty, ErrorState, SkeletonList } from "@/components/ui/StateView";
import { SegmentedFilter } from "@/components/ui/SegmentedFilter";
import { BackLink } from "@/components/ui/BackLink";
import { EventCard } from "./Match";

const chinaDate = (time: string | Date) => formatDateTime(time).slice(0,10);
const calendarCache = { provider: () => new Map() };

export function Calendar({ active }: { active: boolean }) {
  const params = useSearchParams();
  const [today, setToday] = useState(() => chinaDate(new Date()));
  useEffect(() => {
    const timer = setInterval(() => setToday(chinaDate(new Date())), 30000);
    return () => clearInterval(timer);
  }, []);
  const value = params.get("month") ?? "";
  const month = /^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(value) ? value : today.slice(0,7);
  return <>
    <SWRConfig key={month} value={calendarCache}>
      <CalendarMonth active={active} month={month} today={today} />
    </SWRConfig>
    {!active && <Bulletins />}
  </>;
}

function CalendarMonth({ active, month, today }: { active: boolean; month: string; today: string }) {
  const params = useSearchParams();
  const [year, num] = month.split("-").map(Number);
  const first = (new Date(Date.UTC(year, num - 1, 1)).getUTCDay() + 6) % 7;
  const length = new Date(Date.UTC(year, num, 0)).getUTCDate();
  const mine = active && params.get("scope") === "mine";
  const selected = Number(params.get("day"));
  const day = active && Number.isInteger(selected) && selected > 0 && selected <= length
    ? month + "-" + String(selected).padStart(2,"0") : "";
  const { data, error, mutate } = useSWR<EventSummary[]>(`/api/events?status=ALL&month=${month}`, fetcher);
  const matches = (data ?? []).filter(e => (!mine || e.myRegistration) && chinaDate(e.eventTime).startsWith(month))
    .sort((a, b) => Date.parse(a.eventTime) - Date.parse(b.eventTime));
  const dates = new Set(matches.map(e => chinaDate(e.eventTime)));
  const list = day ? matches.filter(e => chinaDate(e.eventTime) === day) : matches;
  function select(nextMonth: string, nextDay = "", nextMine = mine) {
    const query = new URLSearchParams({ view: "calendar", month: nextMonth });
    if (nextDay) query.set("day", String(Number(nextDay.slice(-2))));
    if (nextMine) query.set("scope", "mine");
    window.history[active ? "replaceState" : "pushState"](null, "", "/events?" + query);
  }
  function shift(delta: number) {
    const next = new Date(Date.UTC(year, num - 1 + delta, 1));
    if (next.getUTCFullYear() >= 1000 && next.getUTCFullYear() <= 9999) select(next.toISOString().slice(0,7));
  }
  return <>
    <aside className="md-card calendar-panel" aria-label="赛事日历">
      <div className="calendar-title">
        <h2><MaterialIcon name="calendar" size={21}/>赛事日历</h2>
        {active ? <BackLink href="/events" label="返回列表"/> :
          <button className="md-btn md-btn-text" onClick={() => select(month,"",true)}>我的赛程</button>}
      </div>
      <div className="month-tools">
        <button className="md-icon-btn" aria-label="上月" onClick={() => shift(-1)}>
          <MaterialIcon name="keyboard_arrow_right" style={{transform:"rotate(180deg)"}}/>
        </button>
        <button className="md-btn md-btn-text"
          title={active ? "回到本月" : "查看整月赛事"}
          aria-label={`${year} 年 ${num} 月，${active ? "回到本月" : "查看整月赛事"}`}
          onClick={() => select(active ? today.slice(0,7) : month)}>{year} 年 {num} 月</button>
        <button className="md-icon-btn" aria-label="下月" onClick={() => shift(1)}><MaterialIcon name="keyboard_arrow_right"/></button>
      </div>
      <div className="md-month">
        {Array.from("一二三四五六日", label => <span key={label}>{label}</span>)}
        {Array.from({length}, (_,index) => {
          const date = month + "-" + String(index+1).padStart(2,"0");
          return <button key={date} aria-pressed={day === date} aria-label={date + (dates.has(date) ? " 有赛事" : "")}
            style={index === 0 ? { gridColumnStart: first+1 } : undefined} data-match={dates.has(date)}
            aria-current={today === date ? "date" : undefined} onClick={() => select(month,day === date ? "" : date)}>
            {index+1}
          </button>;
        })}
      </div>
      {error && !data ? <ErrorState onRetry={() => mutate()}/> :
        <div className="calendar-key"><span>有赛事</span><span>北京时间</span></div>}
    </aside>
    {active && <section className="match-list month-results">
      <div className="match-tools">
        <SegmentedFilter value={mine ? "mine" : "all"} ariaLabel="赛程范围"
          options={[{value:"all",label:"全部赛事"},{value:"mine",label:"我的赛程"}]}
          onChange={v => select(month,day,v === "mine")}/>
      </div>
      <div className="calendar-title month-tally">
        <strong aria-live="polite">{day || `${num} 月`}{data && ` · ${list.length} 场`}</strong>
        {day && <button className="md-btn md-btn-text" onClick={() => select(month)}>查看整月</button>}
      </div>
      {!data && !error ? <SkeletonList count={2}/> : !data ? null : list.length ?
        <div className="match-stack md-stagger" key={day+mine}>
          {list.map(e => <EventCard key={e.id} event={e} source={params.toString()}/>)}
        </div> : <Empty icon={<MaterialIcon name="calendar" size={32}/>} text={mine ? "暂无已报名赛事" : "暂无赛事"}/>}
    </section>}
  </>;
}

function Bulletins() {
  const { data } = useSWR<{ items: AnnouncementSummary[] }>("/api/announcements?status=normal&page=1", fetcher);
  if (!data?.items.length) return null;
  return <aside className="md-card bulletins">
    <div className="calendar-title">
      <h2><MaterialIcon name="campaign" size={22}/>最新公告</h2>
      <Link className="md-btn md-btn-text" href="/announcements">全部</Link>
    </div>
    {data.items.slice(0,3).map(a => (
      <Link href={`/announcements/${a.id}`} key={a.id} prefetch={false} transitionTypes={["nav-forward"]}>
        <time dateTime={a.createdAt}>{formatDateTime(a.createdAt).slice(5,10).replace("-","/")}</time>
        <span>{a.title}</span>
      </Link>
    ))}
  </aside>;
}
