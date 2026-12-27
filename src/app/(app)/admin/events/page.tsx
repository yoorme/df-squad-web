"use client";

import { useState } from "react";
import Link from "next/link";
import useSWR from "swr";
import { fetcher } from "@/lib/fetcher";
import { withPageCache } from "@/components/ui/PageCache";
import { usePagedList } from "@/components/ui/ListPaging";
import { useToast } from "@/components/ui/Toast";
import { useConfirm } from "@/components/ui/ConfirmProvider";
import { SkeletonList, ErrorState, Empty } from "@/components/ui/StateView";
import { BackLink } from "@/components/ui/BackLink";
import { formatDateTime } from "@/lib/constants";
import { apiFetch, apiJson } from "@/lib/client-api";
import dynamic from "next/dynamic";
import type { EventSummary, EventManagePatch } from "@/types";

// 仅在展开「分配区 / 编辑区」时才渲染的重组件（含 @dnd-kit 拖拽库）：
// 改为按需加载，管理页首屏不再携带这些 chunk
const TagEditor = dynamic(
  () => import("@/components/events/TagEditor").then((m) => m.TagEditor),
  {
    ssr: false,
    loading: () => <div className="md-skeleton" style={{ height: 36, width: 180 }} aria-hidden />,
  },
);
const AssignView = dynamic(
  () => import("@/components/events/AssignView").then((m) => m.AssignView),
  {
    ssr: false,
    loading: () => <div className="md-skeleton" style={{ height: 200 }} aria-hidden />,
  },
);

// 管理页的赛事条目与列表 API 返回结构一致
type EventItem = EventSummary;

// 输入与服务端保存都以北京时间为准，避免在境外编辑时意外改动开赛时间。
function toLocalInput(iso: string): string {
  if (!iso || !Number.isFinite(Date.parse(iso))) return "";
  return formatDateTime(iso).replace(" ", "T");
}

export default withPageCache(AdminEventsPage);

function AdminEventsPage() {
  const toast = useToast();
  const confirm = useConfirm();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [assigningId, setAssigningId] = useState<string | null>(null);

  const { data, error, isLoading, mutate, pager } = usePagedList<EventItem, "ALL">(
    "/api/events", [{ value: "ALL" }],
  );
  const events = data?.items ?? [];

  const handleArchiveToggle = async (ev: EventItem) => {
    const next = ev.status === "ARCHIVED" ? "UPCOMING" : "ARCHIVED";
    const data = await apiJson("/api/events/manage", "PATCH", { id: ev.id, status: next });
    if (data.ok) {
      toast(ev.status === "ARCHIVED" ? "已恢复" : "已归档", "success");
      mutate();
    } else {
      toast(data.error || "操作失败", "error");
    }
  };

  const handleDelete = async (ev: EventItem) => {
    const yes = await confirm({
      title: "删除赛事",
      message: `确定删除「${ev.title}」吗？所有报名记录将一并删除，无法恢复。`,
      confirmText: "删除",
      danger: true,
    });
    if (!yes) return;
    const data = await apiFetch(`/api/events/manage?id=${ev.id}`, { method: "DELETE" });
    if (data.ok) {
      toast("已删除", "success");
      mutate();
    } else {
      toast(data.error || "删除失败", "error");
    }
  };

  // 保存赛事标签/赛制/分队性质/地图
  const handleSaveEdit = async (ev: EventItem, patch: EventManagePatch) => {
    const data = await apiJson("/api/events/manage", "PATCH", { id: ev.id, ...patch });
    if (data.ok) {
      toast("已保存", "success");
      mutate();
    } else {
      toast(data.error || "保存失败", "error");
    }
  };

  return (
    <div style={{ maxWidth: 920, margin: "0 auto" }}>
      <div style={{ marginBottom: 12 }}>
        <BackLink href="/admin" label="返回管理首页" />
      </div>

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", flexWrap: "wrap", gap: 12, marginBottom: 16 }}>
        <div>
          <h1 className="md-typescale-headline-small" style={{ fontWeight: 600 }}>赛事管理</h1>
          <p className="md-typescale-body-small" style={{ color: "var(--md-sys-color-on-surface-variant)", marginTop: 4 }}>
            修改赛事标签、赛制与分队性质 · 标签可长按或右键编辑/删除
          </p>
        </div>
        <Link href="/admin/events/new" className="md-btn md-btn-filled" transitionTypes={["nav-forward"]}>
          创建赛事
        </Link>
      </div>

      {isLoading && !data ? (
        <SkeletonList count={3} />
      ) : error && !data ? (
        <ErrorState message={error.message || "加载失败"} onRetry={() => mutate()} />
      ) : events.length === 0 ? (
        <div className="md-card" style={{ overflow: "hidden" }}>
          <Empty text="暂无赛事" />
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {events.map((ev) => (
            <EventEditCard
              key={ev.id}
              ev={ev}
              editing={editingId === ev.id}
              assigning={assigningId === ev.id}
              onToggleEdit={() => {
                setEditingId(editingId === ev.id ? null : ev.id);
                setAssigningId(null);
              }}
              onToggleAssign={() => {
                setAssigningId(assigningId === ev.id ? null : ev.id);
                setEditingId(null);
              }}
              onSave={handleSaveEdit}
              onArchiveToggle={() => handleArchiveToggle(ev)}
              onDelete={() => handleDelete(ev)}
            />
          ))}
        </div>
      )}
      {pager}
    </div>
  );
}

function EventEditCard({
  ev,
  editing,
  assigning,
  onToggleEdit,
  onToggleAssign,
  onSave,
  onArchiveToggle,
  onDelete,
}: {
  ev: EventItem;
  editing: boolean;
  assigning: boolean;
  onToggleEdit: () => void;
  onToggleAssign: () => void;
  onSave: (ev: EventItem, patch: EventManagePatch) => void;
  onArchiveToggle: () => void;
  onDelete: () => void;
}) {
  const [natureId, setNatureId] = useState(ev.nature.id);
  // 赛事名称：tag=关联标签 / other=自定义临时名称 / unknown=不展示名称
  const [nameMode, setNameMode] = useState<"tag" | "other" | "unknown">(
    ev.name ? "tag" : ev.customName ? "other" : "unknown"
  );
  const [nameId, setNameId] = useState(ev.name?.id ?? "");
  const [customName, setCustomName] = useState(ev.customName ?? "");
  const [mapId, setMapId] = useState(ev.map?.id ?? "");
  const [opponent, setOpponent] = useState(ev.opponent ?? "");
  const [format, setFormat] = useState<"BO3" | "BO5" | "R2" | null>(ev.format);
  const [squadNatures, setSquadNatures] = useState<Record<string, string>>(
    Object.fromEntries(ev.squads.map((s) => [s.id, s.nature.id]))
  );
  // 赛事时间：datetime-local 输入控件兼容格式 YYYY-MM-DDTHH:mm
  const [eventTime, setEventTime] = useState(toLocalInput(ev.eventTime));
  // 赛事名称标签列表（编辑时懒加载，供 tag 模式选择）；非编辑态 key 传 null，SWR 跳过请求
  const { data: nameTagsData } = useSWR<{ id: string; name: string }[]>(
    editing ? "/api/admin/tags?type=name" : null,
    fetcher
  );
  const nameTags = nameTagsData ?? [];

  // 服务端数据变化时重置本地表单状态：渲染期比较后同步，避免 effect 中 setState 的级联渲染
  //（React 官方「props 变化时调整 state」模式）；键沿用原 effect 的依赖项
  const resetKey = [
    ev.id,
    ev.nature.id,
    ev.name?.id ?? "",
    ev.customName ?? "",
    ev.opponent ?? "",
    ev.map?.id ?? "",
    ev.format ?? "",
    ev.eventTime,
  ].join("|");
  const [prevResetKey, setPrevResetKey] = useState(resetKey);
  if (resetKey !== prevResetKey) {
    setPrevResetKey(resetKey);
    setNatureId(ev.nature.id);
    setNameMode(ev.name ? "tag" : ev.customName ? "other" : "unknown");
    setNameId(ev.name?.id ?? "");
    setCustomName(ev.customName ?? "");
    setMapId(ev.map?.id ?? "");
    setOpponent(ev.opponent ?? "");
    setFormat(ev.format);
    setSquadNatures(Object.fromEntries(ev.squads.map((s) => [s.id, s.nature.id])));
    setEventTime(toLocalInput(ev.eventTime));
  }

  const isArchived = ev.status === "ARCHIVED";

  // 名称是否相对原始状态发生变化
  const nameChanged =
    (nameMode === "tag" ? nameId : ev.name?.id ?? "") !== (ev.name?.id ?? "") ||
    (nameMode === "other" ? customName.trim() : ev.customName ?? "") !== (ev.customName ?? "") ||
    (nameMode === "unknown" && (ev.name || ev.customName));

  const dirty =
    natureId !== ev.nature.id ||
    nameChanged ||
    mapId !== (ev.map?.id ?? "") ||
    opponent.trim() !== (ev.opponent ?? "") ||
    format !== ev.format ||
    eventTime !== toLocalInput(ev.eventTime) ||
    ev.squads.some((s) => squadNatures[s.id] !== s.nature.id);

  return (
    <div className="md-card" style={{ padding: 16 }}>
      {/* 头部 */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap" }}>
        <div style={{ flex: 1, minWidth: 200 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", marginBottom: 6 }}>
            <span className="md-chip" style={{ fontSize: 11 }}>{ev.nature.name}</span>
            {(ev.name || ev.customName) && (
              <span className="md-chip" style={{ fontSize: 11 }}>{ev.name?.name ?? ev.customName}</span>
            )}
            {ev.map && (
              <span className="md-chip" style={{ fontSize: 11 }}>{ev.map.name}</span>
            )}
            {ev.opponent && (
              <span className="md-chip" style={{ fontSize: 11 }}>对手：{ev.opponent}</span>
            )}
            {ev.format && (
              <span className="md-chip" style={{ fontSize: 11, background: "var(--md-sys-color-secondary-container)", color: "var(--md-sys-color-primary)", borderColor: "var(--md-sys-color-primary)" }}>
                {ev.format}
              </span>
            )}
            <span className="md-chip" style={{ fontSize: 11, background: isArchived ? "var(--md-sys-state-layer-pressed)" : "transparent", color: isArchived ? "var(--md-sys-color-on-surface-muted)" : "var(--md-sys-color-success)" }}>
              {isArchived ? "已结束" : "进行中"}
            </span>
          </div>
          <h2 style={{ fontSize: 17, fontWeight: 600, marginBottom: 4 }}>{ev.title}</h2>
          <div style={{ fontSize: 12, color: "var(--md-sys-color-on-surface-variant)" }}>{formatDateTime(ev.eventTime)}</div>
        </div>
        <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
          <button className="md-btn" style={{ fontSize: 12, padding: "4px 10px", minHeight: 28 }} onClick={onToggleEdit}>
            {editing ? "收起" : "编辑"}
          </button>
          <button className="md-btn" style={{ fontSize: 12, padding: "4px 10px", minHeight: 28 }} onClick={onToggleAssign}>
            {assigning ? "收起" : "分配"}
          </button>
          <button className="md-btn md-btn-outlined" style={{ fontSize: 12, padding: "4px 10px", minHeight: 28 }} onClick={onArchiveToggle}>
            {isArchived ? "恢复" : "归档"}
          </button>
          <button className="md-btn md-btn-error" style={{ fontSize: 12, padding: "4px 10px", minHeight: 28 }} onClick={onDelete}>
            删除
          </button>
        </div>
      </div>

      {/* 分配区：拖拽调整队员分队/替补 */}
      {assigning && (
        <div style={{ marginTop: 16, paddingTop: 16, borderTop: "1px solid var(--md-sys-color-outline-variant)" }}>
          <AssignView eventId={ev.id} onClose={onToggleAssign} />
        </div>
      )}

      {/* 编辑区 */}
      {editing && (
        <div style={{ marginTop: 16, paddingTop: 16, borderTop: "1px solid var(--md-sys-color-outline-variant)", display: "flex", flexDirection: "column", gap: 16 }}>
          <div>
            <label className="md-label">赛事时间（北京时间）</label>
            <input
              type="datetime-local" aria-label="赛事时间（北京时间）"
              className="md-input"
              value={eventTime}
              onChange={(e) => setEventTime(e.target.value)}
              style={{ maxWidth: 320 }}
            />
          </div>
          <div>
            <label className="md-label">赛事性质</label>
            <TagEditor type="nature" selectedId={natureId} onSelect={setNatureId} />
          </div>
          <div>
            <label className="md-label">赛事名称</label>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
              <button
                type="button"
                onClick={() => setNameMode("unknown")}
                className={`md-chip ${nameMode === "unknown" ? "md-chip-selected" : ""}`}
                style={{ cursor: "pointer", fontSize: 12, color: nameMode === "unknown" ? "var(--md-sys-color-primary)" : "var(--md-sys-color-on-surface-muted)" }}
              >
                未知
              </button>
              <button
                type="button"
                onClick={() => setNameMode("other")}
                className={`md-chip ${nameMode === "other" ? "md-chip-selected" : ""}`}
                style={{ cursor: "pointer", fontSize: 12, color: nameMode === "other" ? "var(--md-sys-color-primary)" : "var(--md-sys-color-on-surface-muted)" }}
              >
                其他
              </button>
              {nameTags.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => { setNameId(n.id); setNameMode("tag"); }}
                  className={`md-chip ${nameMode === "tag" && nameId === n.id ? "md-chip-selected" : ""}`}
                  style={{ cursor: "pointer", fontSize: 12 }}
                >
                  {n.name}
                </button>
              ))}
            </div>
            {nameMode === "other" && (
              <input
                type="text"
                className="md-input"
                style={{ marginTop: 8, maxWidth: 320 }}
                aria-label="自定义赛事名称" value={customName}
                onChange={(e) => setCustomName(e.target.value)}
                placeholder="输入自定义赛事名称（至少 1 个字符）"
              />
            )}
          </div>
          <div>
            <label className="md-label">对手</label>
            <input
              type="text"
              className="md-input"
              aria-label="对手" value={opponent}
              onChange={(e) => setOpponent(e.target.value)}
              placeholder="请输入对手名称"
              style={{ maxWidth: 320 }}
            />
          </div>
          <div>
            <label className="md-label">赛事地图</label>
            <TagEditor type="map" selectedId={mapId} onSelect={setMapId} />
          </div>
          <div>
            <label className="md-label">赛制</label>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button
                type="button"
                onClick={() => setFormat(null)}
                className={`md-chip ${format === null ? "md-chip-selected" : ""}`}
                style={{ cursor: "pointer", fontSize: 12, color: format === null ? "var(--md-sys-color-primary)" : "var(--md-sys-color-on-surface-muted)" }}
              >
                未知
              </button>
              {(["BO3", "BO5", "R2"] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setFormat(format === f ? null : f)}
                  className={`md-chip ${format === f ? "md-chip-selected" : ""}`}
                  style={{ cursor: "pointer", fontSize: 12 }}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>
          <div>
            <label className="md-label">分队性质</label>
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {ev.squads.map((s) => (
                <div key={s.id} style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                  <div style={{ fontSize: 12, color: "var(--md-sys-color-on-surface-muted)" }}>
                    第 {s.index} 队 · {s.registeredCount}/{s.capacity} 人
                  </div>
                  <TagEditor
                    type="squadNature"
                    selectedId={squadNatures[s.id]}
                    onSelect={(id) => setSquadNatures((prev) => ({ ...prev, [s.id]: id }))}
                  />
                </div>
              ))}
            </div>
          </div>
          <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
            <button
              className="md-btn md-btn-filled"
              style={{ fontSize: 13 }}
              disabled={!dirty}
              onClick={() => {
                const patch: EventManagePatch = {};
                if (natureId !== ev.nature.id) patch.natureId = natureId;
                // 赛事时间：变化时发送 datetime-local 字符串，后端按北京时间解析
                if (eventTime !== toLocalInput(ev.eventTime)) patch.eventTime = eventTime;
                // 赛事名称：按模式发送 nameId（null=未知/其他）+ customName（其他时为输入值）
                if (nameChanged) {
                  patch.nameId = nameMode === "tag" ? nameId : null;
                  patch.customName = nameMode === "other" ? customName.trim() : null;
                }
                if (mapId !== (ev.map?.id ?? "")) patch.mapId = mapId || null;
                if (opponent.trim() !== (ev.opponent ?? "")) patch.opponent = opponent.trim();
                if (format !== ev.format) patch.format = format;
                const changedSquads = ev.squads
                  .filter((s) => squadNatures[s.id] !== s.nature.id)
                  .map((s) => ({ id: s.id, natureId: squadNatures[s.id] }));
                if (changedSquads.length > 0) patch.squads = changedSquads;
                onSave(ev, patch);
              }}
            >
              保存修改
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
