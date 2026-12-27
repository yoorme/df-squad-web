"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AuthPanel, AuthField, AuthSubmit } from "@/components/layout/AuthPanel";
import { signIn } from "next-auth/react";
import { useToast } from "@/components/ui/Toast";


interface LoginFormProps {
  teamPrefix: string;
  // 图标版本号（iconUpdatedAt 时间戳）：拼在 /favicon.ico?v= 后，
  // 管理员更换图标后刷新页面即可看到新图标（绕过浏览器缓存）
  iconVersion: number;
}

// 校验登录后跳转地址：只允许本站相对路径。
// callbackUrl 来自 URL 查询参数（可被任意构造），直接 router.push 会造成：
//   · 开放重定向（?callbackUrl=https://evil.com 钓鱼）
//   · javascript: 伪协议在应用源内执行脚本
// 规则：必须以单个 "/" 开头（排除 "//evil.com" 协议相对地址与其它任何带 scheme 的串）
function safeCallbackUrl(raw: string | null): string {
  if (!raw) return "/";
  if (!raw.startsWith("/") || raw.startsWith("//")) return "/";
  // 反斜杠会被部分浏览器当作路径分隔符（/\evil.com），一并拒绝
  if (raw.startsWith("/\\")) return "/";
  return raw;
}

export function LoginForm({ teamPrefix, iconVersion }: LoginFormProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const callbackUrl = safeCallbackUrl(searchParams.get("callbackUrl"));
  const toast = useToast();

  const [error, setError] = useState("");

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    if (!username.trim()) {
      setError("请填写昵称");
      document.getElementById("login-username")?.focus();
      return;
    }
    setLoading(true);
    setError("");
    try {
      // 服务端兼容昵称及「战队前缀 + 昵称」，允许密码管理器填入完整用户名。
      const res = await signIn("credentials", { username: username.trim(), password, redirect: false });
      if (!res?.ok || res.error) {
        setError("昵称或密码有误，请检查后重试");
        document.getElementById("login-username")?.focus();
        setLoading(false);
        return;
      }
      toast("登录成功", "success");
      router.replace(callbackUrl);
      router.refresh();
    } catch {
      setError("暂时无法登录，请检查网络后重试");
      setLoading(false);
    }
  };

  return (
    <AuthPanel teamPrefix={teamPrefix} iconVersion={iconVersion}>
      <form onSubmit={handleSubmit} onInput={() => setError("")}>
        <AuthField id="login-username" kind="nickname" label="昵称" placeholder="请输入昵称" prefix={teamPrefix}
          value={username} setValue={setUsername} invalid={!!error} />
        <AuthField id="login-password" kind="password" label="密码" placeholder="请输入密码"
          value={password} setValue={setPassword}/>
        <AuthSubmit loading={loading} error={error} />
      </form>
    </AuthPanel>
  );
}
