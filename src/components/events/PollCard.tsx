"use client";

import Link from "next/link";
import { MaterialIcon } from "@/components/icons/MaterialIcon";
import { formatDateTime } from "@/lib/constants";
import type { PollSummary, PollSummaryOption } from "@/types/polls";

// 20 人上限进度条：每行 20 格容量，全部实心填充；超过 20 人时在下方追加下一行。
export function PollProgress({ count }: { count: number }) {
  const total = Math.max(0, count);
  const bars = Math.max(1, Math.ceil(total / 20));
  return (
    <div className="poll-progress" role="img" aria-label={total + " 人"}>
      {Array.from({ length: bars }, (_, index) => {
        const filled = Math.min(20, Math.max(0, total - index * 20));
        return (
          <div className="poll-progress-bar" key={index}>
            {filled > 0 && <span className="poll-progress-fill" style={{ flexGrow: filled }}/>}
            {filled < 20 && <span className="poll-progress-empty" style={{ flexGrow: 20 - filled }}/>}
          </div>
        );
      })}
    </div>
  );
}

function optionLabel({ date, time }: PollSummaryOption) {
  const weekday = new Date(date + "T00:00:00Z").getUTCDay();
  return `${date} 周${"日一二三四五六"[weekday]} · ${time ?? "仅日期"}`;
}

// 时间统计卡片与公告卡片使用相同的结构、圆角与图标位置；下方逐个展示候选日期时间及各自的进度条。
export function PollCard({ poll, source }: { poll: PollSummary; source: string }) {
  return (
    <Link
      href={`/events/polls/${poll.id}?${source}`}
      className="md-card md-feed-card md-announcement"
      prefetch={false}
      transitionTypes={["nav-forward"]}
    >
      <span className="md-feed-icon" data-unread={!poll.voted && !poll.closedAt && !poll.isArchived}>
        <MaterialIcon name="schedule" />
      </span>
      <div>
        <div className="md-feed-row">
          {poll.voted && <span className="md-status is-new">已投票</span>}
          {poll.isArchived ? <span className="md-status">已归档</span>
            : poll.closedAt && <span className="md-status">已结束</span>}
          <time dateTime={poll.createdAt}>{formatDateTime(poll.createdAt)}</time>
        </div>
        <h2 className="md-typescale-title-medium">{poll.title}</h2>
        <p className="md-feed-meta">
          {poll.creator} 发起 · {poll.participantCount} 人参与 · {poll.optionCount} 个时间
        </p>
        {poll.options.map(option => (
          <div className="poll-option-progress" key={option.date + "T" + (option.time ?? "")}>
            <div className="poll-option-row">
              <span className="poll-option-label">{optionLabel(option)}</span>
              <span>{option.votes} 人</span>
            </div>
            <PollProgress count={option.votes}/>
          </div>
        ))}
      </div>
      <MaterialIcon name="keyboard_arrow_right" size={20} />
    </Link>
  );
}
