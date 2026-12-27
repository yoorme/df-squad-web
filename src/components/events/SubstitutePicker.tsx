"use client";

import { useRef, useState } from "react";
import useSWR from "swr";
import { MaterialIcon } from "@/components/icons/MaterialIcon";
import { Modal } from "@/components/ui/Modal";
import { useConfirm } from "@/components/ui/ConfirmProvider";
import { ErrorState, Loading } from "@/components/ui/StateView";
import { useToast } from "@/components/ui/Toast";
import { apiJson } from "@/lib/client-api";
import { fetcher } from "@/lib/fetcher";
import { matchesMember, toggleSelection } from "@/lib/member-search";
import type { Member } from "@/types";
import { useDeadline } from "./Deadline";

interface PickerSubstitute {
  registrationId: string;
  userId: string;
  username: string;
  nickname: string;
  duties?: { name: string }[];
  abilities?: { name: string }[];
  operators?: { name: string }[];
}

interface PickerEvent {
  id: string;
  title: string;
  eventTime: string;
  status: "UPCOMING" | "ARCHIVED";
  squads: { members: { userId: string }[] }[];
  substitutes: PickerSubstitute[];
}

interface Props {
  event: PickerEvent;
  busy?: boolean;
  detail?: boolean;
  reload: () => Promise<unknown>;
}

export function SubstitutePicker({ event, busy, detail = false, reload }: Props) {
  const deadline = useDeadline(event.eventTime);
  const toast = useToast();
  const confirm = useConfirm();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [review, setReview] = useState(false);
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const [removedRegs, setRemovedRegs] = useState<Set<string>>(new Set());
  const [error, setError] = useState("");
  const search = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const { data, error: membersError, mutate } = useSWR<Member[]>(open ? "/api/members" : null, fetcher);

  const working = saving || removing !== null;
  const currentSubs = event.substitutes.filter(s => !removedRegs.has(s.registrationId));
  const registeredIds = new Set([
    ...event.squads.flatMap(s => s.members.map(m => m.userId)),
    ...currentSubs.map(m => m.userId),
  ]);
  const eligible = (data ?? []).filter(m => !registeredIds.has(m.id));
  const selected = eligible.filter(m => picked.has(m.id));
  const visible = review ? selected : eligible.filter(m => matchesMember(m, query));
  const allPicked = visible.length > 0 && visible.every(m => picked.has(m.id));
  const closed = event.status !== "UPCOMING" || !deadline || deadline.closed;

  function begin() {
    setQuery("");
    setPicked(new Set());
    setReview(false);
    setRemovedRegs(new Set());
    setRemoving(null);
    setError("");
    setOpen(true);
  }

  function filter(value: string, onlySelected = false) {
    setQuery(value);
    setReview(onlySelected);
    list.current?.scrollTo(0, 0);
  }

  async function submit() {
    if (closed || busy || working || !selected.length) return;
    setSaving(true);
    setError("");
    const result = await apiJson<{ added: number; skipped: number }>("/api/admin/events/substitutes", "POST", {
      eventId: event.id, userIds: selected.map(m => m.id),
    });
    if (!result.ok) {
      setError(result.error);
      setSaving(false);
      return;
    }
    const { added, skipped } = result.data;
    try {
      if (!await reload()) throw new Error();
      const summary = skipped ? `，跳过 ${skipped} 名已报名或不可用的成员` : "";
      toast(`已添加 ${added} 名替补${summary}`, skipped ? "info" : "success");
    } catch {
      toast(`已添加 ${added} 名替补，名单刷新失败，请刷新页面`, "warning");
    } finally {
      setSaving(false);
      setOpen(false);
    }
  }

  async function remove(sub: PickerSubstitute) {
    if (closed || busy || working) return;
    const yes = await confirm({
      title: "移出替补池",
      message: `确定将 ${sub.nickname || sub.username} 移出替补池吗？将取消其本场报名，截止前可重新报名。`,
      confirmText: "移出",
      danger: true,
    });
    if (!yes) return;
    setRemoving(sub.registrationId);
    setError("");
    try {
      const response = await fetch(
        `/api/admin/events/substitutes?eventId=${encodeURIComponent(event.id)}&registrationId=${encodeURIComponent(sub.registrationId)}`,
        { method: "DELETE" },
      );
      const result = await response.json().catch(() => null) as
        { ok: true; data: { removed: number } } | { ok: false; error: string } | null;
      if (!response.ok || !result?.ok) {
        const message = result && !result.ok ? result.error : "移出失败，请重试";
        setError(message);
        if (response.status === 409) void reload();
        return;
      }
      setRemovedRegs(prev => new Set(prev).add(sub.registrationId));
      setPicked(prev => { const next = new Set(prev); next.delete(sub.userId); return next; });
      toast(`已将 ${sub.nickname || sub.username} 移出替补池`, "success");
      try {
        if (!await reload()) throw new Error();
      } catch {
        toast("已移出替补池，名单刷新失败，请刷新页面", "warning");
      }
    } catch {
      setError("网络错误，请稍后重试");
    } finally {
      setRemoving(null);
    }
  }

  return <>
    {!closed && (
      <button type="button" className={detail ? "md-btn reserve-direct" : "md-btn md-btn-filled"} disabled={busy} aria-haspopup="dialog"
        title={busy ? "请先完成分队调整" : "管理本场替补池"} onClick={begin}>
        <MaterialIcon name={detail ? "settings" : "add"} size={18}/>{detail ? "管理替补池队员" : "管理替补池"}
      </button>
    )}
    <Modal open={open} title="管理替补池" maxWidth="560px" onClose={() => { if (!working) setOpen(false); }}
      footer={<>
        <button type="button" className="md-btn md-btn-text" disabled={working} onClick={() => setOpen(false)}>取消</button>
        <button type="button" className="md-btn md-btn-filled" onClick={submit}
          disabled={closed || busy || working || !selected.length || !!membersError}>
          {saving ? "添加中…" : selected.length ? `加入替补池（${selected.length}）` : "加入替补池"}
        </button>
      </>}>
      <div className="reserve-picker">
        <p className="reserve-event">{event.title}</p>
        <section className="reserve-current" aria-label="当前替补">
          <div className="reserve-tools">
            <span>当前替补 {currentSubs.length} 人</span>
            {currentSubs.length > 0 && <small>移出即取消其本场报名</small>}
          </div>
          {currentSubs.length === 0 ? <p className="reserve-empty">暂无替补</p> : (
            <div className="reserve-list reserve-current-list" role="group" aria-label="当前替补名单">
              {currentSubs.map(sub => {
                const tags = [...(sub.duties ?? []), ...(sub.abilities ?? []), ...(sub.operators ?? [])]
                  .filter(tag => tag.name !== "无").map(tag => tag.name);
                const name = sub.nickname || sub.username;
                return <div className="reserve-row" key={sub.registrationId}>
                  <span className="reserve-initial" aria-hidden>{Array.from(name)[0]}</span>
                  <span>
                    <strong>{name}</strong>
                    {tags.length > 0 && <small title={tags.join(" · ")}>{tags.join(" · ")}</small>}
                  </span>
                  <button type="button" className="md-icon-btn" title="移出替补池"
                    aria-label={`将 ${name} 移出替补池`}
                    disabled={closed || busy || working}
                    onClick={() => remove(sub)}>
                    <MaterialIcon name="delete" size={20}/>
                  </button>
                </div>;
              })}
            </div>
          )}
        </section>
        <h3 className="reserve-subtitle">添加成员</h3>
        {!review && <div className="member-search">
          <MaterialIcon name="search" size={21}/>
          <input type="search" ref={search} aria-label="搜索未报名成员" autoComplete="off" value={query}
            disabled={working} placeholder="搜索昵称、能力、职责或干员" onChange={e => filter(e.target.value)}/>
          {query && <button type="button" className="md-icon-btn" aria-label="清除搜索"
            disabled={working} onClick={() => { filter(""); search.current?.focus(); }}>
            <MaterialIcon name="close" size={20}/></button>}
        </div>}
        {membersError ? <ErrorState message="成员列表加载失败" onRetry={() => mutate()}/> :
          !data ? <Loading/> : <>
            <div className="reserve-tools">
              <span aria-live="polite">{review ? "已选成员" : query.trim() ? "匹配" : "未报名"} {visible.length} 人</span>
              {!review && <button type="button" disabled={!visible.length || working}
                onClick={() => setPicked(prev => toggleSelection(prev, visible.map(m => m.id)))}>
                {allPicked ? "取消全选" : query.trim() ? "全选结果" : "全选"}
              </button>}
              <button type="button" disabled={working || (!review && !selected.length)}
                onClick={() => filter(query, !review)}>
                {review ? "返回选择" : `已选 ${selected.length} 人`}
              </button>
            </div>
            <div className="reserve-list" role="group" aria-label={review ? "已选成员" : "未报名成员"} ref={list}>
              {!visible.length && <p>{review ? "尚未选择成员" : !eligible.length ? "所有可用成员都已报名" : "没有匹配的成员"}</p>}
              {visible.map(member => {
                const tags = [...member.duties, ...member.abilities, ...(member.operators ?? [])]
                  .filter(tag => tag.name !== "无").map(tag => tag.name);
                return <label key={member.id}>
                  <input type="checkbox" checked={picked.has(member.id)} disabled={working} aria-label={member.username}
                    onChange={() => setPicked(prev => toggleSelection(prev,[member.id]))}/>
                  <span className="reserve-initial" aria-hidden>{Array.from(member.nickname)[0]}</span>
                  <span>
                    <strong>{member.username}</strong>
                    {tags.length > 0 && <small title={tags.join(" · ")}>{tags.join(" · ")}</small>}
                  </span>
                </label>;
              })}
            </div>
          </>}
        {(closed || error) && <p className="reserve-error" role="alert">{closed ? "报名已截止，无法增删替补" : error}</p>}
      </div>
    </Modal>
  </>;
}
