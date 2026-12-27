import { ViewTransition } from "react";
import Link from "next/link";
import { MaterialIcon } from "@/components/icons/MaterialIcon";
import { Deadline } from "@/components/events/Deadline";
import { formatDateTime } from "@/lib/constants";
import { rosterSlots, TEAM_SIZE } from "@/lib/roster";
import type { EventSummary } from "@/types";

const weekday = new Intl.DateTimeFormat("zh-CN", { weekday: "short", timeZone: "Asia/Shanghai" });

export function Roster({ event }: { event: EventSummary }) {
  const { totalRegistered: count, totalSubstitutes: subs, requiredCount } = event;
  const { main, reserve, free } = rosterSlots(count, subs);
  return (
    <div className="roster">
      <div className="roster-counts">
        <span className="roster-main">报名 <b>{count}</b> / {requiredCount}</span>
        {subs > 0 && <span className="roster-reserve">替补 <strong>{subs}</strong></span>}
        {event.status === "UPCOMING" && <Deadline time={event.eventTime}/>}
      </div>
      <div className="roster-meter" role="img" aria-label={`${TEAM_SIZE} 人阵容，正式 ${count} 人，替补 ${subs} 人`}>
        {main > 0 && <span className="filled" style={{ flexGrow: main }}/>}
        {reserve > 0 && <span className="reserve" style={{ flexGrow: reserve }}/>}
        {free > 0 && <span style={{ flexGrow: free }}/>}
      </div>
    </div>
  );
}

export function MatchInfo({ event, detail = false }: { event: EventSummary; detail?: boolean }) {
  const archived = event.status === "ARCHIVED";
  const mine = event.myRegistration;
  const name = event.name?.name || event.customName;
  const heading = event.opponent
    ? [name, `对阵 ${event.opponent}`].filter(Boolean).join(" · ")
    : event.title;
  const date = formatDateTime(event.eventTime);
  const Heading = detail ? "h1" : "h2";
  return <>
    <div className="match-top">
      <time dateTime={event.eventTime} title="北京时间">
        <MaterialIcon name="schedule" size={18}/>
        {date.slice(0,10).replaceAll("-",".")} {weekday.format(new Date(event.eventTime))}　
        <b>{date.slice(11)}</b>
      </time>
      {!detail && !archived && !event.isRead && <span className="unread">未读</span>}
      {archived && <span className="md-status">已结束</span>}
      {mine && <span className="md-status enlisted"><MaterialIcon name="check_circle" size={15}/>
        {mine.isSubstitute ? "替补中" : "已报名"}
      </span>}
    </div>
    <div className="match-title">
      <ViewTransition name={`event-title-${event.id}`} share="md-shared-morph">
        <Heading>{heading}</Heading>
      </ViewTransition>
      {!detail && <MaterialIcon name="keyboard_arrow_right" size={23}/>}
    </div>
    <div className="match-tags">
      <span>{event.nature.name}</span>
      {event.map && <span><MaterialIcon name="map" size={16}/>{event.map.name}</span>}
      {event.format && <span>{event.format}</span>}
      {detail && <span>{event.squads.length} 个分队</span>}
    </div>
    <Roster event={event} />
  </>;
}

export function EventCard({ event, source }: { event: EventSummary; source: string }) {
  return (
    <Link href={`/events/${event.id}${source ? "?"+source : ""}`} prefetch={false} className="md-card match-card" transitionTypes={["nav-forward"]}>
      <MatchInfo event={event}/>
      {event.squads.length > 0 && <div className="match-squads">
        {event.squads.map(s => <span key={s.id} data-mine={s.id === event.myRegistration?.squadId}>
          {s.nature.name} {s.registeredCount}/{s.capacity}
        </span>)}
      </div>}
    </Link>
  );
}
