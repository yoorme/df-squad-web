"use client";

import { useState } from "react";
import { signIn, signOut, useSession } from "next-auth/react";
import useSWR from "swr";
import { useToast } from "@/components/ui/Toast";
import { useConfirm } from "@/components/ui/ConfirmProvider";
import { Loading, ErrorState } from "@/components/ui/StateView";
import { PageHeader } from "@/components/ui/PageHeader";
import { AppearanceButton } from "@/components/theme/ThemeFromIcon";
import { MaterialIcon } from "@/components/icons/MaterialIcon";
import { Identity } from "@/components/ui/MemberProfile";
import { fetcher } from "@/lib/fetcher";

interface Ability { id: string; name: string; category: "INFANTRY" | "VEHICLE"; sortOrder: number; }
interface Duty { id: string; name: string; sortOrder: number; }
interface Operator { id: string; name: string; faction?: string | null; sortOrder: number; }

interface MyInfo {
  id: string;
  username: string;
  nickname: string;
  role: "ADMIN" | "MEMBER";
  createdAt: string;
  teamPrefix: string;
  abilities: Ability[];
  duties: Duty[];
  operators: Operator[];
}

export default function MePage() {
  const toast = useToast();
  const confirm = useConfirm();
  const { update } = useSession();

  const { data: info, error, mutate: reloadInfo } = useSWR<MyInfo>("/api/me", fetcher);
  const { data: optionsData, error: optionsError, mutate: reloadOptions } = useSWR<{
    abilities: Ability[];
    duties: Duty[];
    operators: Operator[];
  }>("/api/options", fetcher);
  const options = optionsData ?? { abilities: [], duties: [], operators: [] };

  // 编辑状态
  const [editingNickname, setEditingNickname] = useState(false);
  const [tempNickname, setTempNickname] = useState("");
  const [editingPassword, setEditingPassword] = useState(false);
  const [oldPwd, setOldPwd] = useState("");
  const [newPwd, setNewPwd] = useState("");
  const [confirmPwd, setConfirmPwd] = useState("");
  const [loading, setLoading] = useState(false);

  const patch = async (payload: Record<string, unknown>) => {
    setLoading(true);
    try {
      const res = await fetch("/api/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!data.ok) {
        toast(data.error || "保存失败", "error");
        return false;
      }
      toast("保存成功", "success");
      // 改密后原会话已经失效，等新凭据重新登录后再刷新。
      if (!payload.password) await reloadInfo();
      return true;
    } catch {
      toast("网络连接失败，请稍后重试", "error");
      return false;
    } finally {
      setLoading(false);
    }
  };

  const handleSaveNickname = async () => {
    if (!tempNickname.trim()) {
      toast("昵称不能为空", "warning");
      return;
    }
    if (await patch({ nickname: tempNickname.trim() })) {
      // 同步刷新 session 中的用户名，使导航栏等处立即显示新昵称
      await update({ name: (info?.teamPrefix ?? "") + tempNickname.trim() });
      setEditingNickname(false);
    }
  };

  const handleSavePassword = async () => {
    if (!oldPwd) {
      toast("请输入当前密码", "warning");
      return;
    }
    if (!newPwd || newPwd.length < 6) {
      toast("新密码至少 6 位", "warning");
      return;
    }
    if (newPwd !== confirmPwd) {
      toast("两次密码不一致", "warning");
      return;
    }
    // 旧密码由服务端强制校验（防止会话被盗后绕过前端直接改密），失败会 toast 提示
    if (await patch({ password: newPwd, oldPassword: oldPwd })) {
      // 仅在本机用刚提交的新密码建立新会话，其他设备的旧会话不能自行续期。
      setLoading(true);
      setEditingPassword(false);
      setOldPwd("");
      setNewPwd("");
      setConfirmPwd("");
      try {
        const login = await signIn("credentials", { username: info?.username, password: newPwd, redirect: false });
        if (!login?.ok || login.error) throw new Error();
        await reloadInfo();
      } catch {
        toast("密码已更新，请使用新密码重新登录", "warning");
        window.location.replace("/login");
      } finally {
        setLoading(false);
      }
    }
  };

  const handleLogout = async () => {
    const ok = await confirm({
      title: "退出登录",
      message: "确定要退出登录吗？",
      confirmText: "退出",
      danger: true,
    });
    if (ok) {
      await signOut({ callbackUrl: "/login" });
    }
  };

  if (!info) {
    if (error) {
      return <ErrorState message={error.message || "加载失败"} onRetry={() => reloadInfo()} />;
    }
    return <Loading />;
  }

  return (
    <div className="page-stack">
      <PageHeader title="我的" actions={<AppearanceButton label/>}/>
      <div className="account-layout">
        <div className="page-stack">
          <section className="md-card profile-card">
            <Identity member={info}/>
            {editingNickname ?
              <form className="profile-edit" onSubmit={e => { e.preventDefault(); void handleSaveNickname(); }}>
                <label htmlFor="nickname">昵称</label>
                <div className="md-field-group">
                  {!!info.teamPrefix && <span className="md-field-prefix">{info.teamPrefix}</span>}
                  <input className="md-input" id="nickname" name="nickname" autoComplete="nickname"
                    value={tempNickname} onChange={e => setTempNickname(e.target.value)} required/>
                </div>
                <EditActions loading={loading} cancel={() => setEditingNickname(false)}/>
              </form> :
              <button className="profile-line" onClick={() => { setTempNickname(info.nickname); setEditingNickname(true); }}>
                <b>昵称</b><span>{info.nickname}</span><MaterialIcon name="edit" size={19}/>
              </button>}
            {editingPassword ?
              <form className="profile-edit" onSubmit={e => { e.preventDefault(); void handleSavePassword(); }}>
                <input hidden name="username" value={info.username} readOnly autoComplete="username"/>
                <label>当前密码<input name="password" type="password" className="md-input" autoComplete="current-password"
                  value={oldPwd} onChange={e => setOldPwd(e.target.value)} required/></label>
                <label>新密码<input name="new-password" type="password" className="md-input" autoComplete="new-password"
                  placeholder="至少 6 位" value={newPwd} onChange={e => setNewPwd(e.target.value)} required/></label>
                <label>确认新密码<input name="confirm-password" type="password" className="md-input" autoComplete="new-password"
                  value={confirmPwd} onChange={e => setConfirmPwd(e.target.value)} required/></label>
                <EditActions loading={loading} cancel={() => {
                  setEditingPassword(false); setOldPwd(""); setNewPwd(""); setConfirmPwd("");
                }}/>
              </form> :
              <button className="profile-line" onClick={() => setEditingPassword(true)}>
                <b>修改密码</b><MaterialIcon name="lock" size={19}/>
              </button>}
          </section>
          <button className="md-btn md-btn-outlined logout" onClick={handleLogout}>退出登录</button>
        </div>
        <section className="md-card profile-card player-tags">
          <h2>作战资料</h2>
          {optionsError && <ErrorState message="可选标签加载失败" onRetry={() => reloadOptions()}/>}
          <TagField title="能力" current={info.abilities} options={optionsData && [
            {name:"步兵", tags:options.abilities.filter(a => a.category === "INFANTRY")},
            {name:"载具", tags:options.abilities.filter(a => a.category === "VEHICLE")},
          ]} loading={loading} save={ids => patch({ abilityIds:ids })} />
          <TagField title="职责" current={info.duties} options={optionsData && [{name:"",tags:options.duties}]}
            loading={loading} save={ids => patch({ dutyIds:ids })}/>
          <TagField title="擅长干员" current={info.operators} options={optionsData && [{name:"",tags:options.operators}]}
            loading={loading} save={ids => patch({ operatorIds:ids })}/>
        </section>
      </div>
    </div>
  );
}

function EditActions({ loading, cancel }: { loading:boolean; cancel:()=>void }) {
  return <div className="edit-actions">
    <button type="button" className="md-btn md-btn-text" disabled={loading} onClick={cancel}>取消</button>
    <button type="submit" className="md-btn md-btn-filled" disabled={loading}>{loading ? "保存中…" : "保存"}</button>
  </div>;
}

type Tag = { id:string; name:string; category?:string };
function TagField({ title, current, options, loading, save }: {
  title:string; current:Tag[]; options?:{name:string; tags:Tag[]}[];
  loading:boolean; save:(ids:string[])=>Promise<boolean>;
}) {
  const [selected,setSelected] = useState<string[] | null>(null);
  if (!selected) {
    const groups = title === "能力" ? [
      {name:"步兵",tags:current.filter(t => t.category === "INFANTRY")},
      {name:"载具",tags:current.filter(t => t.category === "VEHICLE")},
    ] : [{name:"",tags:current.filter(t=>t.name !== "无")}];
    return <button className="profile-line" disabled={!options} aria-label={`编辑${title}`}
      onClick={() => setSelected(current.filter(t => options?.some(g => g.tags.some(tag => tag.id === t.id))).map(t=>t.id))}>
      <b>{title}</b>
      <span className="read-tags">
        {groups.map(g => <span key={g.name}>
          {g.name && <small>{g.name}</small>}
          {g.tags.length ? g.tags.map(t => <span key={t.id}>{t.name}</span>) : "暂无"}
        </span>)}
      </span>
      <MaterialIcon name="edit" size={19}/>
    </button>;
  }
  return <form className="profile-edit" onSubmit={async e => {
    e.preventDefault();
    if (await save(selected)) setSelected(null);
  }}>
    <b>{title}</b>
    {options?.map(group => <fieldset key={group.name}>
      {group.name && <legend>{group.name}</legend>}
      <div className="tag-options">
        {group.tags.map(t => {
          const checked = selected.includes(t.id);
          return <button key={t.id} type="button" aria-pressed={checked} disabled={loading}
            onClick={() => setSelected(checked ? selected.filter(id => id !== t.id) : [...selected,t.id])}>
            {checked && <MaterialIcon name="check" size={16}/>}{t.name}
          </button>;
        })}
      </div>
    </fieldset>)}
    <EditActions loading={loading || !options} cancel={() => setSelected(null)}/>
  </form>;
}
