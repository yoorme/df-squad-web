"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useSession } from "next-auth/react";
import useSWR from "swr";
import { BackLink } from "@/components/ui/BackLink";
import { PollProgress } from "@/components/events/PollCard";
import { useConfirm } from "@/components/ui/ConfirmProvider";
import { withPageCache } from "@/components/ui/PageCache";
import { ErrorState, SkeletonDetail } from "@/components/ui/StateView";
import { useToast } from "@/components/ui/Toast";
import { formatDateTime } from "@/lib/constants";
import { fetcher } from "@/lib/fetcher";
import { pollReturn, pollSource } from "@/lib/poll-navigation";
import type { PollDetail } from "@/types/polls";
import { deletePoll, slotLabel, writePoll } from "../poll";
import styles from "../polls.module.css";

export default withPageCache(PollPage);

function PollPage() {
  const { id } = useParams<{ id: string }>();
  const search = useSearchParams();
  const fromAnnouncements = search.get("from") === "announcements";
  const back = pollReturn(search);
  const source = pollSource(search, fromAnnouncements ? "announcements" : "polls");
  return (
    <div className={`md-feed ${styles.page}`}>
      <BackLink href={back}
        label={fromAnnouncements ? "返回公告" : "返回时间统计"}/>
      <Ballot key={id} id={id} source={source} back={back}/>
    </div>
  );
}

type Action = "vote" | "withdraw" | "close" | "archive" | "delete";

function Ballot({ id, source, back }: { id: string; source: string; back: string }) {
  const { data: session } = useSession();
  const router = useRouter();
  const confirm = useConfirm();
  const toast = useToast();
  const isAdmin = session?.user?.role === "ADMIN";
  // 未开始编辑时跟随其他设备的操作，轮询名单时保留本页尚未提交的选择。
  const [draft, setDraft] = useState<string[] | null>(null);
  const [pending, setPending] = useState<Action | null>(null);
  const { data: poll, error, mutate } = useSWR<PollDetail>(
    "/api/events/polls?id=" + encodeURIComponent(id), fetcher,
    {
      refreshInterval: data => data?.closedAt || data?.isArchived ? 0 : 15000,
      shouldRetryOnError: e => ![401, 403, 404].includes(e.status),
    },
  );
  if (error && (!poll || [401, 403, 404].includes(error.status))) {
    return <ErrorState message={error.message} onRetry={() => mutate()}/>;
  }
  if (!poll) return <SkeletonDetail/>;

  const archived = !!poll.isArchived;
  const ended = !!poll.closedAt;
  const readOnly = archived || ended;
  const saved = poll.options.filter(o => o.selected).map(o => o.id);
  const allowed = new Set(poll.options.map(o => o.id));
  const selection = readOnly || !draft ? saved : draft.filter(optionId => allowed.has(optionId));
  const changed = saved.length !== selection.length || saved.some(id => !selection.includes(id));
  const busy = pending !== null;

  async function submit(action: "vote" | "withdraw" | "close") {
    if (busy || readOnly) return;
    if (action === "close" && !await confirm({
      title: "结束投票",
      message: "结束后将保留当前统计结果，所有人都无法再投票、改票或撤票。" +
        (changed ? " 你尚未提交的选择不会计入结果。" : ""),
      confirmText: "结束投票", danger: true,
    })) return;
    if (action === "withdraw" && !await confirm({
      title: "撤票", message: "确定撤回你在本题中的所有选择吗？结束前可以重新投票。",
      confirmText: "撤票", danger: true,
    })) return;
    setPending(action);
    try {
      const save = action === "close" ? writePoll("PATCH", { id, closed: true })
        : writePoll("PUT", { id, optionIds: action === "withdraw" ? [] : selection });
      await mutate(save, { revalidate: false });
      setDraft(null);
      toast(action === "close" ? "投票已结束" : action === "withdraw" ? "已撤票" : "投票已保存", "success");
    } catch (e) {
      toast(e instanceof Error ? e.message : "操作失败，请重试", "error");
      // 其他管理员可能已结束投票，或者请求已成功但回包丢失。
      void mutate();
    } finally {
      setPending(null);
    }
  }

  async function toggleArchive() {
    if (busy) return;
    const next = !archived;
    if (!await confirm({
      title: next ? "归档时间统计" : "恢复时间统计",
      message: next
        ? "归档后普通成员将看不到该时间统计，且不能再投票。确定归档吗？"
        : "恢复后该时间统计将对全员重新可见。确定恢复吗？",
      confirmText: next ? "归档" : "恢复",
      danger: next,
    })) return;
    setPending("archive");
    try {
      const updated = await writePoll("PATCH", { id, archived: next });
      await mutate(updated, { revalidate: false });
      setDraft(null);
      toast(next ? "已归档" : "已恢复", "success");
    } catch (e) {
      toast(e instanceof Error ? e.message : "操作失败，请重试", "error");
      void mutate();
    } finally {
      setPending(null);
    }
  }

  async function remove() {
    if (busy) return;
    if (!await confirm({
      title: "删除时间统计",
      message: "确定要删除此时间统计吗？删除后无法恢复，所有选项和投票记录将一并删除。",
      confirmText: "删除", danger: true,
    })) return;
    setPending("delete");
    try {
      await deletePoll(id);
      toast("已删除", "success");
      router.replace(back);
    } catch (e) {
      toast(e instanceof Error ? e.message : "删除失败", "error");
      setPending(null);
    }
  }

  return (
    <>
      <header className="md-card match-card">
        <div className="match-top">
          {archived ? <span className="md-status">已归档</span>
            : <span className={ended ? "md-status" : "md-status is-new"}>{ended ? "已结束" : "进行中"}</span>}
          <span>{poll.creator} 发起</span>
          <time dateTime={poll.createdAt}>{formatDateTime(poll.createdAt)}</time>
          {poll.voted && <span className="md-status enlisted">已投票</span>}
        </div>
        <div className="match-title"><h1>{poll.title}</h1></div>
        <div className="match-tags">
          <span>{poll.participantCount} 人参与</span>
          <span>{poll.optionCount} 个时间</span>
          <span>北京时间</span>
        </div>
        <div className={styles.help}>
          <p>{archived ? "已归档，仅管理员可见；恢复后重新对全员开放。"
            : poll.closedAt ? formatDateTime(poll.closedAt) + " 已结束，仅可查看结果。"
            : "勾选所有可以参加的时间，结束前可改票或撤票。投票名单对全队可见。"}</p>
          {!archived && !ended && isAdmin && (
            <button className="md-btn md-btn-outlined" disabled={busy} onClick={() => submit("close")}>
              {pending === "close" ? "结束中…" : "结束投票"}
            </button>
          )}
        </div>
        {isAdmin && (
          <div className={styles.adminRow}>
            <Link href={`/events/polls/${id}/edit?${source}`}
              className="md-btn md-btn-outlined">编辑</Link>
            <button type="button" className="md-btn md-btn-outlined" disabled={busy} onClick={toggleArchive}>
              {pending === "archive" ? "处理中…" : archived ? "恢复" : "归档"}
            </button>
            <button type="button" className="md-btn md-btn-error" disabled={busy} onClick={remove}>
              {pending === "delete" ? "删除中…" : "删除"}
            </button>
          </div>
        )}
      </header>
      {error && <ErrorState message="结果更新失败" onRetry={() => mutate()}/>}
      <section aria-label={readOnly ? "投票结果" : "可参加的时间，可多选"} className={styles.options}>
        {poll.options.map(option => {
          const count = option.voters.length;
          const checked = selection.includes(option.id);
          const label = slotLabel(option);
          const Row = readOnly ? "div" : "label";
          return (
            <article className={`md-card ${styles.option}`} data-selected={checked} key={option.id}>
              <Row className={styles.choice}>
                {!readOnly && (
                  <input type="checkbox" checked={checked} aria-label={label} disabled={busy}
                    onChange={() => setDraft(checked ? selection.filter(v => v !== option.id) : [...selection, option.id])}/>
                )}
                <span>{label}</span>
                <strong>{count} 人</strong>
              </Row>
              <PollProgress count={count}/>
              {readOnly && checked && <p className={styles.mine}>我的选择</p>}
              {count > 0 && (
                <details className={styles.roster}>
                  <summary aria-label={`${label} 的投票名单，${count} 人`}>投票名单</summary>
                  <ul>{option.voters.map(person => (
                    <li key={person.id} data-me={person.id === session?.user?.id}>{person.nickname}</li>
                  ))}</ul>
                </details>
              )}
            </article>
          );
        })}
      </section>
      {!readOnly && (
        <footer className={`md-card ${styles.actions}`}>
          <span aria-live="polite">已选 {selection.length} 项</span>
          {poll.voted && (
            <button className="md-btn md-btn-text" disabled={busy} onClick={() => submit("withdraw")}>
              {pending === "withdraw" ? "撤票中…" : "撤票"}
            </button>
          )}
          <button className="md-btn md-btn-filled" disabled={busy || !selection.length || !changed} onClick={() => submit("vote")}>
            {pending === "vote" ? "保存中…" : poll.voted ? "保存修改" : "提交投票"}
          </button>
        </footer>
      )}
    </>
  );
}
