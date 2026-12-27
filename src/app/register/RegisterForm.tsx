"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AuthPanel, AuthField, AuthSubmit } from "@/components/layout/AuthPanel";
import { signIn } from "next-auth/react";
import { useToast } from "@/components/ui/Toast";

interface RegisterFormProps {
  teamPrefix: string;
  iconVersion: number;
}

export function RegisterForm({ teamPrefix, iconVersion }: RegisterFormProps) {
  const router = useRouter();
  const toast = useToast();

  const [invitationCode, setInvitationCode] = useState("");
  const [nickname, setNickname] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);

  const [error, setError] = useState({ id: "", text: "" });
  function fail(id: string, text: string) {
    setError({ id, text });
    document.getElementById(id)?.focus();
    setLoading(false);
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    if (!invitationCode.trim()) return fail("reg-invite", "请填写邀请码");
    if (!nickname.trim()) return fail("reg-nickname", "请填写昵称");
    if (teamPrefix && nickname.trim().startsWith(teamPrefix)) return fail("reg-nickname", "无需重复填写战队前缀");
    if (password.length < 6) return fail("reg-password", "密码至少需要 6 位");
    if (password !== confirmPassword) return fail("reg-confirm", "两次输入的密码不一致");
    setLoading(true);
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          invitationCode: invitationCode.trim(),
          nickname: nickname.trim(),
          password,
        }),
      });
      const data = await res.json();
      if (!data.ok) {
        fail("reg-invite", data.error || "注册失败，请检查填写的信息");
        return;
      }
      toast("注册成功，正在登录…", "success");
      const login = await signIn("credentials", {
        username: data.data.username, password, redirect: false,
      }).catch(() => null);
      if (!login?.ok || login.error) toast("注册成功，请使用新账号登录", "info");
      router.replace(login?.ok && !login.error ? "/events" : "/login");
      router.refresh();
    } catch {
      fail("reg-invite", "网络连接失败，请稍后重试");
    }
  };

  return (
    <AuthPanel register teamPrefix={teamPrefix} iconVersion={iconVersion}>
      <form onSubmit={handleSubmit} onInput={() => setError({id:"",text:""})}>
        <AuthField id="reg-invite" label="邀请码" kind="invite" placeholder="请输入战队邀请码"
          value={invitationCode} setValue={setInvitationCode} invalid={error.id === "reg-invite"}/>
        <AuthField id="reg-nickname" label="昵称" kind="nickname" prefix={teamPrefix} placeholder="请输入昵称"
          value={nickname} setValue={setNickname} invalid={error.id === "reg-nickname"}/>
        <AuthField id="reg-password" label="密码" kind="new-password" placeholder="至少 6 位"
          value={password} setValue={setPassword} invalid={error.id === "reg-password"}/>
        <AuthField id="reg-confirm" label="确认密码" kind="new-password" placeholder="请再次输入密码"
          value={confirmPassword} setValue={setConfirmPassword} invalid={error.id === "reg-confirm"}/>
        <AuthSubmit loading={loading} error={error.text} register />
      </form>
    </AuthPanel>
  );
}
