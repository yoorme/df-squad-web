"use client";

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import useSWR from "swr";
import {
  DndContext,
  PointerSensor,
  useSensor,
  useSensors,
  useDraggable,
  useDroppable,
  type DragEndEvent,
} from "@dnd-kit/core";
import { useToast } from "@/components/ui/Toast";
import { Modal } from "@/components/ui/Modal";
import { MaterialIcon } from "@/components/icons/MaterialIcon";
import { formatDateTime } from "@/lib/constants";
import { fetcher } from "@/lib/fetcher";
import { apiJson } from "@/lib/client-api";
import { SubstitutePicker } from "./SubstitutePicker";

interface Ability { id: string; name: string; category: string; }
interface Duty { id: string; name: string; }
interface Member {
  registrationId: string;
  userId: string;
  username: string;
  nickname: string;
  abilities: Ability[];
  duties: Duty[];
}
interface Squad {
  id: string;
  index: number;
  capacity: number;
  nature: { id: string; name: string };
  registeredCount: number;
  members: Member[];
}
interface EventDetail {
  id: string;
  status: "UPCOMING" | "ARCHIVED";
  title: string;
  eventTime: string;
  squads: Squad[];
  substitutes: Member[];
}

const PickMember = createContext<(member: Member) => void>(() => {});

interface Props {
  eventId: string;
  onClose: () => void;
}

// 管理员分配视图：拖拽队员在分队间、分队与替补间移动
//
// 超容暂存 + 合规自动保存：
// - 拖拽只更新本地状态，允许分队暂时超容量（方便来回调换）
// - 超容时显示警告，不落库
// - 所有分队人数 ≤ capacity 时，对比服务器快照自动批量保存
// - 保存失败回滚到服务器快照
export function AssignView({ eventId, onClose }: Props) {
  const toast = useToast();
  const [event, setEvent] = useState<EventDetail | null>(null);
  const [saving, setSaving] = useState(false);
  const [picked, setPicked] = useState<Member | null>(null);

  // 服务器当前分布快照：registrationId → squadId（null = 替补池）。
  // 用 state 而非 ref：待保存变更需要在渲染期读取它参与计算
  const [serverMap, setServerMap] = useState<Map<string, string | null> | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } })
  );

  // 数据源：SWR 拉取 + onSuccess 播种本地可编辑副本。
  // 关闭聚焦/重连自动刷新，避免拖拽中的本地状态被服务端数据覆盖；
  // 需要在保存失败时回滚 → 显式调用 load()（mutate）
  const {
    isLoading: loading,
    error: loadError,
    mutate: load,
  } = useSWR<EventDetail>(`/api/events?id=${encodeURIComponent(eventId)}`, fetcher, {
    // 每次展开都重新初始化编辑快照，包括短时间内收起再展开。
    dedupingInterval: 0,
    errorRetryCount: 2,
    revalidateOnFocus: false,
    revalidateOnReconnect: false,
    onSuccess: (data) => {
      setEvent(data);
      setServerMap(buildServerMap(data));
    },
  });

  // 拖拽结束：仅更新本地状态（允许超容），保存由自动保存逻辑统一处理
  const handleDragEnd = (dragEvent: DragEndEvent) => {
    const { active, over } = dragEvent;
    if (!over) return;
    move(String(active.id),String(over.id));
  };

  // 点选和拖放走同一套调队、容量校验与保存流程。
  function move(regId: string, targetId: string) {
    setPicked(null);
    const targetSquadId = targetId === "sub" ? null : targetId;

    if (!event) return;
    // 判断当前所在容器，避免同容器内无意义的移动
    const inSquad = event.squads.find((s) => s.members.some((m) => m.registrationId === regId));
    const currentContainer = inSquad ? inSquad.id : "sub";
    if (currentContainer === targetId) return;

    setEvent((prev) => {
      if (!prev) return prev;
      let member: Member | undefined;
      let squads = prev.squads.map((s) => {
        const idx = s.members.findIndex((m) => m.registrationId === regId);
        if (idx >= 0) {
          member = s.members[idx];
          return { ...s, members: s.members.filter((_, i) => i !== idx), registeredCount: s.registeredCount - 1 };
        }
        return s;
      });
      let substitutes = prev.substitutes;
      const subIdx = prev.substitutes.findIndex((m) => m.registrationId === regId);
      if (subIdx >= 0) {
        member = prev.substitutes[subIdx];
        substitutes = prev.substitutes.filter((_, i) => i !== subIdx);
      }
      if (!member) return prev;
      const movedMember = member; // 闭包内 member 类型收窄失效，用常量保存非空值
      if (targetSquadId === null) {
        substitutes = [...substitutes, movedMember];
      } else {
        squads = squads.map((s) =>
          s.id === targetSquadId
            ? { ...s, members: [...s.members, movedMember], registeredCount: s.registeredCount + 1 }
            : s
        );
      }
      return { ...prev, squads, substitutes };
    });
  };

  // 派生状态：超容分队列表 + 未保存的变更
  const overfullSquads = event?.squads.filter((s) => s.registeredCount > s.capacity) ?? [];
  const pendingMoves = (() => {
    if (!event || !serverMap) return [];
    const moves: { registrationId: string; targetSquadId: string | null }[] = [];
    for (const s of event.squads) {
      for (const m of s.members) {
        if (serverMap.get(m.registrationId) !== s.id) {
          moves.push({ registrationId: m.registrationId, targetSquadId: s.id });
        }
      }
    }
    for (const m of event.substitutes) {
      if (serverMap.get(m.registrationId) !== null) {
        moves.push({ registrationId: m.registrationId, targetSquadId: null });
      }
    }
    return moves;
  })();

  // 自动保存：合规（无超容）且有变更时触发。
  // 保存成功更新 serverMap，唤醒保存期间的后续拖动。失败时只刷新名单，不重放旧请求。
  const savingRef = useRef(false);
  useEffect(() => {
    if (!event || savingRef.current) return;
    if (overfullSquads.length > 0 || pendingMoves.length === 0) return;

    const doSave = async () => {
      savingRef.current = true;
      setSaving(true);
      try {
        const data = await apiJson<{ updated?: number }>("/api/events/assign", "PATCH",
          { eventId: event.id, moves: pendingMoves });
        if (data.ok) {
          // 同步服务器快照
          const map = new Map(serverMap ?? []);
          for (const mv of pendingMoves) map.set(mv.registrationId, mv.targetSquadId);
          setServerMap(map);
          if (data.data.updated) toast("已自动保存", "success");
        } else {
          toast(data.error || "保存失败，请重新确认名单", "error");
          setPicked(null);
          setServerMap(null);
          setEvent(null);
          await load();
        }
      } finally {
        savingRef.current = false;
        setSaving(false);
      }
    };
    doSave();
    // pendingMoves 和 overfullSquads 完全由 event 与 serverMap 派生。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [event, serverMap]);

  if (loading) {
    return <div style={{ textAlign: "center", padding: 40, color: "var(--md-sys-color-on-surface-variant)" }}>加载中...</div>;
  }
  if (loadError && !event) {
    return (
      <div style={{ padding: 24, textAlign: "center" }}>
        <div style={{ marginBottom: 12, color: "var(--md-sys-color-error)" }}>
          {loadError.message || "加载失败"}
        </div>
        <button className="md-btn md-btn-outlined" onClick={() => load()}>
          重试
        </button>
      </div>
    );
  }
  if (!event) {
    return <div style={{ padding: 24, textAlign: "center", color: "var(--md-sys-color-on-surface-variant)" }}>赛事不存在</div>;
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
        <div style={{ fontSize: 13, color: "var(--md-sys-color-on-surface-variant)" }}>
          点选队员或拖动手柄调整分队 · {formatDateTime(event.eventTime)}
          {saving && <span style={{ marginLeft: 8, color: "var(--md-sys-color-primary)" }}>保存中...</span>}
          {!saving && overfullSquads.length === 0 && pendingMoves.length === 0 && (
            <span style={{ marginLeft: 8, color: "var(--md-sys-color-success)" }}>已保存</span>
          )}
          {!saving && overfullSquads.length === 0 && pendingMoves.length > 0 && (
            <span style={{ marginLeft: 8, color: "var(--md-sys-color-warning)" }}>待保存 {pendingMoves.length} 项</span>
          )}
        </div>
        <button className="md-btn md-btn-sm" onClick={onClose}>
          关闭
        </button>
      </div>

      {/* 超容警告：暂存态提示，阻止自动保存 */}
      {overfullSquads.length > 0 && (
        <div
          style={{
            padding: "12px 16px",
            borderRadius: "var(--md-sys-shape-corner-small)",
            background: "var(--md-sys-color-warning-container)",
            border: "1px solid var(--md-sys-color-warning)",
            fontSize: 13,
            color: "var(--md-sys-color-on-warning-container)",
          }}
        >
          ⚠ 超员未保存：{overfullSquads.map((s) => `第 ${s.index} 队 ${s.registeredCount}/${s.capacity}`).join("、")}
          。可继续拖拽调换，所有分队人数不超过容量后将自动保存。
        </div>
      )}

      <PickMember.Provider value={setPicked}>
      <DndContext sensors={sensors} onDragEnd={handleDragEnd}>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(260px,100%), 1fr))", gap: 12 }}>
          {event.squads.map((s) => (
            <SquadColumn key={s.id} squad={s} />
          ))}
        </div>

        {/* 替补池 */}
        <SubstituteColumn substitutes={event.substitutes}>
          <SubstitutePicker event={event} busy={saving || pendingMoves.length > 0} reload={load}/>
        </SubstituteColumn>
      </DndContext>
      </PickMember.Provider>
      <Modal open={!!picked} title="调整分队" onClose={() => setPicked(null)} maxWidth="440px">
        {picked && <div className="move-targets">
          <p>将 <b>{picked.nickname}</b> 调至</p>
          {event.squads.map(s => {
            const here = s.members.some(m => m.registrationId === picked.registrationId);
            return <button className="md-btn" key={s.id} disabled={here}
              onClick={() => move(picked.registrationId,s.id)}>
              第 {s.index} 队 · {s.nature.name}
              <span>{here ? "当前分队" : `${s.registeredCount}/${s.capacity}`}</span>
            </button>;
          })}
          <button className="md-btn" disabled={event.substitutes.some(m => m.registrationId === picked.registrationId)}
            onClick={() => move(picked.registrationId,"sub")}>替补<span>{event.substitutes.length} 人</span></button>
          <small>分队超员时暂存调整，人数合规后自动保存。</small>
        </div>}
      </Modal>
    </div>
  );
}

// 从赛事详情构建服务器分布快照
function buildServerMap(event: EventDetail): Map<string, string | null> {
  const map = new Map<string, string | null>();
  for (const s of event.squads) {
    for (const m of s.members) map.set(m.registrationId, s.id);
  }
  for (const m of event.substitutes) map.set(m.registrationId, null);
  return map;
}

// 分队列：可放置区域 + 队员卡片
function SquadColumn({ squad }: { squad: Squad }) {
  const { setNodeRef, isOver } = useDroppable({ id: squad.id });
  const full = squad.registeredCount >= squad.capacity;
  const overfull = squad.registeredCount > squad.capacity;

  return (
    <div
      ref={setNodeRef}
      style={{
        background: isOver
          ? "var(--md-sys-color-secondary-container)"
          : "var(--md-sys-color-surface-container-low)",
        border: `2px dashed ${
          isOver
            ? "var(--md-sys-color-primary)"
            : overfull
              ? "var(--md-sys-color-warning)"
              : full
                ? "var(--md-sys-color-error)"
                : "var(--md-sys-color-outline-variant)"
        }`,
        borderRadius: "var(--md-sys-shape-corner-medium)",
        padding: 12,
        minHeight: 120,
        transition:
          "background-color var(--md-sys-motion-duration-short4) var(--md-sys-motion-easing-standard), border-color var(--md-sys-motion-duration-short4) var(--md-sys-motion-easing-standard)",
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
        <span style={{ fontSize: 13, fontWeight: 600 }}>
          第 {squad.index} 队 · {squad.nature.name}
        </span>
        <span
          style={{
            fontSize: 11,
            color: overfull
              ? "var(--md-sys-color-warning)"
              : full
                ? "var(--md-sys-color-error)"
                : "var(--md-sys-color-on-surface-variant)",
          }}
        >
          {squad.registeredCount}/{squad.capacity}
        </span>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        {squad.members.length === 0 ? (
          <div style={{ fontSize: 12, color: "var(--md-sys-color-on-surface-muted)", textAlign: "center", padding: 12 }}>
            拖拽队员到此
          </div>
        ) : (
          squad.members.map((m) => <MemberCard key={m.registrationId} member={m} />)
        )}
      </div>
    </div>
  );
}

// 替补池：可放置区域
function SubstituteColumn({ substitutes, children }: { substitutes: Member[]; children: ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: "sub" });

  return (
    <div
      ref={setNodeRef}
      style={{
        background: isOver
          ? "var(--md-sys-color-secondary-container)"
          : "var(--md-sys-color-surface-container-low)",
        border: `2px dashed ${
          isOver ? "var(--md-sys-color-primary)" : "var(--md-sys-color-outline-variant)"
        }`,
        borderRadius: "var(--md-sys-shape-corner-medium)",
        padding: 12,
        minHeight: 80,
        transition:
          "background-color var(--md-sys-motion-duration-short4) var(--md-sys-motion-easing-standard), border-color var(--md-sys-motion-duration-short4) var(--md-sys-motion-easing-standard)",
      }}
    >
      <div className="reserve-header">
        <h3>替补池 <span>{substitutes.length} 人</span></h3>
        {children}
      </div>
      {substitutes.length === 0 ? (
        <div style={{ fontSize: 12, color: "var(--md-sys-color-on-surface-muted)", textAlign: "center", padding: 12 }}>
          暂无替补，可将已报名队员拖到这里
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {substitutes.map((m) => <MemberCard key={m.registrationId} member={m} />)}
        </div>
      )}
    </div>
  );
}

// 队员卡片：可拖拽
function MemberCard({ member }: { member: Member }) {
  const pick = useContext(PickMember);
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: member.registrationId });
  const duty = member.duties.find(d => d.name !== "无");
  const skills = member.abilities.map(a => a.name).slice(0,3).join(" · ");
  return (
    <div ref={setNodeRef} className="move-card" data-dragging={isDragging}
      style={{ transform: transform ? `translate3d(${transform.x}px, ${transform.y}px, 0)` : undefined }}>
      <button type="button" onClick={() => pick(member)} aria-haspopup="dialog" aria-label={`调整${member.nickname}的分队`}>
        <strong>{member.nickname}</strong>
        {duty && <span>{duty.name}</span>}
        {skills && <small>{skills}</small>}
      </button>
      <button type="button" {...attributes} {...listeners} className="md-icon-btn"
        aria-label={`拖动${member.nickname}`} onClick={() => pick(member)}>
        <MaterialIcon name="drag_indicator" size={20}/>
      </button>
    </div>
  );
}
