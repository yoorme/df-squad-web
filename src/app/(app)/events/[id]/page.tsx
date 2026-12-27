"use client";

import { useEffect, useRef, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useSession } from "next-auth/react";
import useSWR from "swr";
import { withPageCache } from "@/components/ui/PageCache";
import { useToast } from "@/components/ui/Toast";
import { useConfirm } from "@/components/ui/ConfirmProvider";
import { SkeletonDetail, ErrorState } from "@/components/ui/StateView";
import { BackLink } from "@/components/ui/BackLink";
import { useDeadline } from "@/components/events/Deadline";
import { MatchInfo } from "@/components/events/Match";
import { MaterialIcon } from "@/components/icons/MaterialIcon";
import { fetcher } from "@/lib/fetcher";
import type { EventDetail, EventMember, MyRegistration } from "@/types";

const SubstitutePicker = dynamic(
  () => import("@/components/events/SubstitutePicker").then(m => m.SubstitutePicker),
  { ssr: false }
);

export default withPageCache(EventDetailPage);

function EventDetailPage() {
  const params = useParams<{ id: string }>();
  const { data: session } = useSession();
  const router = useRouter();
  const source = useSearchParams().toString();
  const toast = useToast();
  const confirm = useConfirm();
  const myUserId = session?.user?.id;
  // 报名操作去重：连点两次会发出两个 POST，虽然唯一索引能保证数据一致，
  // 但第二次会返回"您已报名"的误导提示；网络异常也会让按钮悬空
  const [pendingAction, setPendingAction] = useState(false);

  // SWR 数据层：15 秒自动轮询（归档后停止）、页面重新聚焦时刷新、请求去重
  const {
    data: event,
    error,
    isLoading,
    mutate,
  } = useSWR<EventDetail>(
    params.id ? `/api/events?id=${encodeURIComponent(params.id)}` : null,
    fetcher,
    {
      refreshInterval: (latest) => (latest?.status === "ARCHIVED" ? 0 : 15000),
      revalidateOnFocus: true,
    }
  );

  // 读取详情会更新已读状态，刷新持久化布局里的未读数。
  const readId = event?.id;
  useEffect(() => {
    if (readId) router.refresh();
  }, [readId, router]);

  // 记录上一次已知版本号，用于检测后台轮询拉到的新数据是否真的有变化
  const lastVersionRef = useRef<string | undefined>(undefined);
  // 标记下一次刷新是用户自己的操作触发的，不应弹"数据已同步"提示
  const skipSyncToastRef = useRef(false);

  useEffect(() => {
    if (!event) return;
    if (
      lastVersionRef.current !== undefined &&
      lastVersionRef.current !== event.version &&
      !skipSyncToastRef.current
    ) {
      toast("数据已同步至最新", "info");
    }
    skipSyncToastRef.current = false;
    lastVersionRef.current = event.version;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [event?.version]);

  // 用户主动操作后的刷新：不弹同步提示
  const reloadAfterMutation = () => {
    skipSyncToastRef.current = true;
    return mutate();
  };

  if (isLoading && !event) {
    return <SkeletonDetail />;
  }
  if (error) {
    const status = (error as { status?: number }).status;
    if (status === 404) {
      return <div className="md-card" style={{ padding: 40, textAlign: "center" }}>赛事不存在</div>;
    }
    return <ErrorState message={error.message || "加载失败"} onRetry={() => mutate()} />;
  }
  if (!event) {
    return <div className="md-card" style={{ padding: 40, textAlign: "center" }}>赛事不存在</div>;
  }

  const myReg = event.myRegistration;

  // 队员报名
  const handleRegister = async (squadId: string | null, asSubstitute: boolean) => {
    if (pendingAction) return;
    setPendingAction(true);
    try {
      const res = await fetch("/api/events/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ eventId: event.id, squadId, asSubstitute }),
      });
      const data = await res.json();
      if (data.ok) {
        // 若服务端因分队满员回退为替补
        if (data.data?.fellbackToSubstitute) {
          toast(data.data.message || "该分队已满，已自动加入替补", "warning");
        } else {
          toast(asSubstitute ? "已加入替补" : "报名成功", "success");
        }
        reloadAfterMutation();
      } else {
        toast(data.error || "报名失败", "error");
      }
    } catch {
      toast("网络错误，请稍后重试", "error");
    } finally {
      setPendingAction(false);
    }
  };

  const handleCancel = async () => {
    if (!myReg || pendingAction) return;
    const yes = await confirm({
      title: "取消报名",
      message: "确定要取消报名吗？取消后可重新报名。",
      confirmText: "取消报名",
      danger: true,
    });
    if (!yes) return;
    // 找到我的 registrationId
    const regId = findMyRegistrationId(event, myUserId);
    if (!regId) return toast("未找到报名记录", "error");
    setPendingAction(true);
    try {
      const res = await fetch(`/api/events/register?registrationId=${regId}`, { method: "DELETE" });
      const data = await res.json();
      if (data.ok) {
        toast("已取消报名", "success");
        reloadAfterMutation();
      } else {
        // 409 表示报名记录已被其他操作改变（如管理员已移动）
        if (res.status === 409) {
          toast(data.error || "报名状态已变化", "warning");
          reloadAfterMutation();
        } else {
          toast(data.error || "取消失败", "error");
        }
      }
    } catch {
      toast("网络错误，请稍后重试", "error");
    } finally {
      setPendingAction(false);
    }
  };

  return (
    <div className="event-detail">
      <BackLink href={source ? "/events?" + source : "/events"} label="返回赛事列表" />
      <section className="md-card match-card">
        <MatchInfo event={event} detail/>
      </section>
      <SquadDisplayView
        event={event}
        myReg={myReg}
        myUserId={myUserId}
        adminReload={session?.user?.role === "ADMIN" ? reloadAfterMutation : undefined}
        pending={pendingAction}
        onRegister={handleRegister}
        onCancel={handleCancel}
      />
    </div>
  );
}

function findMyRegistrationId(event: EventDetail, userId?: string): string | null {
  if (!userId) return null;
  for (const s of event.squads) {
    const m = s.members.find((m) => m.userId === userId);
    if (m) return m.registrationId;
  }
  const sub = event.substitutes.find((m) => m.userId === userId);
  return sub?.registrationId || null;
}

// 队员视图：只读分队 + 报名按钮
function SquadDisplayView({
  event,
  myReg,
  myUserId,
  adminReload,
  pending,
  onRegister,
  onCancel,
}: {
  event: EventDetail;
  myReg: MyRegistration | null;
  myUserId?: string;
  adminReload?: () => Promise<unknown>;
  pending?: boolean;
  onRegister: (squadId: string | null, asSubstitute: boolean) => void;
  onCancel: () => void;
}) {
  const deadline = useDeadline(event.eventTime);
  const open = event.status !== "ARCHIVED" && deadline && !deadline.closed;

  return (
    <section className="squad-grid">
      <header>
        <h2>分队与报名</h2>
        {myReg && open && <button onClick={onCancel} className="md-btn md-btn-outlined cancel-match" disabled={pending}>取消报名</button>}
      </header>
      {event.squads.map(s => {
        const mine = myReg?.squadId === s.id;
        const remaining = s.capacity - s.registeredCount;
        return <article key={s.id} className="md-card squad-row" data-mine={mine}>
          <header>
            <span className="squad-index">{String(s.index).padStart(2,"0")}</span>
            <div><h3>{s.nature.name}</h3>
              <p>第 {s.index} 队 · {s.registeredCount}/{s.capacity}</p>
            </div>
            {mine ? <span className="md-status enlisted">我的分队</span> :
              open && !myReg && remaining > 0 ?
                <button className="md-btn" onClick={() => onRegister(s.id,false)} disabled={pending}
                  aria-label={`报名第 ${s.index} 队 ${s.nature.name}`}>
                  <MaterialIcon name="add" size={18}/>报名
                </button> :
              open && <span className="md-status">{remaining <= 0 ? "已满" : `余 ${remaining} 位`}</span>}
          </header>
          <div className="squad-members">
            {s.members.map(m => <MemberChip key={m.userId} member={m} isMe={m.userId === myUserId}/>)}
            {!s.members.length && <span>暂无队员</span>}
          </div>
        </article>;
      })}
      <article className="md-card squad-row" data-mine={!!myReg?.isSubstitute}>
        <header>
          <span className="squad-index"><MaterialIcon name="groups"/></span>
          <div><h3>替补</h3><p>{event.totalSubstitutes} 人</p></div>
          {myReg?.isSubstitute ? <span className="md-status enlisted">替补中</span> :
           open && !myReg && <button onClick={() => onRegister(null,true)}
             className="md-btn md-btn-outlined" disabled={pending}>加入替补</button>}
        </header>
        {adminReload && <SubstitutePicker detail event={event} busy={pending} reload={adminReload}/>}
        <div className="squad-members">
          {event.substitutes.map(m => <MemberChip key={m.userId} member={m} isMe={m.userId === myUserId}/>)}
          {!event.substitutes.length && <span>暂无替补</span>}
        </div>
      </article>
    </section>
  );
}

function MemberChip({ member, isMe }: { member: EventMember; isMe?: boolean }) {
  const duty = member.duties.find(d => d.name !== "无");
  const abilityLabels = member.abilities.map(a => a.name).slice(0,3);
  return (
    <Link href={`/members/${member.userId}`} prefetch={false} data-me={isMe} transitionTypes={["nav-forward"]}>
      <strong>{member.nickname}</strong>
      {duty && <b>{duty.name}</b>}
      {abilityLabels.length > 0 && <span>{abilityLabels.join(" · ")}</span>}
    </Link>
  );
}
