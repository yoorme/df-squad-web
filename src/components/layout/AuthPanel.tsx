"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { MaterialIcon } from "@/components/icons/MaterialIcon";
import { AppearanceButton } from "@/components/theme/ThemeFromIcon";
import { Landscape } from "@/components/theme/Landscape";
import { prefixDisplayName } from "@/lib/constants";

export function AuthPanel({ teamPrefix, iconVersion, register = false, children }: {
  teamPrefix: string; iconVersion: number; register?: boolean; children: ReactNode;
}) {
  return (
    <main className={`auth-page${register ? " is-register" : ""}`}>
      <div className="auth-box">
        <div className="auth-visual">
          <Landscape />
          <div className="auth-brand">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/favicon.ico?v=${iconVersion}`} alt="" width="44" height="44" />
            <div>
              <strong translate="no">{prefixDisplayName(teamPrefix)} 战队</strong>
              <span>三角洲行动</span>
            </div>
          </div>
          <div className="mode-insignia">
            <span>全面战场</span><span>胜者为王</span><b>20<span>v</span>20</b>
          </div>
        </div>
        <AppearanceButton />
        <section className="auth-content md-page-enter">
          <h1>{register ? "加入战队" : "欢迎归队"}</h1>
          <p>{register ? "请向战队管理员获取邀请码" : "登录战队账号，查看赛程与公告"}</p>
          {children}
          <div className="auth-alt">
            {register ? "已有账号？" : "还没有账号？"}
            <Link href={register ? "/login" : "/register"} transitionTypes={[register ? "nav-back" : "nav-forward"]}>
              {register ? "返回登录" : "凭邀请码注册"}
            </Link>
          </div>
        </section>
      </div>
    </main>
  );
}

export function AuthField({ label, id, kind, prefix, value, setValue, placeholder, invalid }: {
  label: string; id: string; kind: "nickname" | "password" | "invite" | "new-password";
  prefix?: string; value: string; setValue: (value: string) => void; placeholder: string; invalid?: boolean;
}) {
  const [visible, setVisible] = useState(false);
  const password = kind.endsWith("password");
  return (
    <div>
      <label htmlFor={id}>{label}</label>
      <div className="auth-control">
        <MaterialIcon name={password ? "lock" : kind === "invite" ? "invite" : "person"} size={21} />
        {prefix && <span translate="no">{prefix}</span>}
        <input id={id} name={id} type={password && !visible ? "password" : "text"}
          value={value} placeholder={placeholder} required autoCapitalize="none" spellCheck={false}
          aria-invalid={invalid || undefined} aria-describedby={invalid ? "form-feedback" : undefined}
          autoComplete={kind === "nickname" ? "username" : kind === "password" ? "current-password" :
            kind === "invite" ? "off" : "new-password"}
          onChange={e => setValue(e.target.value)}/>
        {password && <button className="md-icon-btn" type="button"
          aria-label={`${visible ? "隐藏" : "显示"}${label}`} aria-controls={id}
          onClick={() => setVisible(v => !v)}>
          <MaterialIcon name={visible ? "visibility_off" : "visibility"} size={20}/>
        </button>}
      </div>
    </div>
  );
}

export function AuthSubmit({ loading, error, register }: { loading: boolean; error: string; register?: boolean }) {
  return <>
    {error && <div className="auth-error" id="form-feedback" role="alert">
      <MaterialIcon name="error" size={18}/>{error}
    </div>}
    <button className="md-btn md-btn-filled auth-submit" type="submit" disabled={loading}>
      {loading && <span className="md-spinner" aria-hidden />}
      {register ? (loading ? "注册中…" : "注册并登录") : (loading ? "登录中…" : "登录")}
      {!loading && <MaterialIcon name="east" size={21}/>}
    </button>
  </>;
}
