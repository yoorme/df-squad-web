"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import useSWR from "swr";
import { useToast } from "@/components/ui/Toast";
import { useConfirm } from "@/components/ui/ConfirmProvider";
import { Loading, ErrorState } from "@/components/ui/StateView";
import { fetcher } from "@/lib/fetcher";
import { apiFetch, apiJson } from "@/lib/client-api";
import { prefixDisplayName, normalizeTeamPrefix, PREFIX_SEPARATOR } from "@/lib/constants";

interface TeamSettings {
  teamPrefix: string;
  hasCustomIcon: boolean;
  iconVersion: number;
}

export default function AdminTeamPage() {
  const toast = useToast();
  const confirm = useConfirm();
  const router = useRouter();

  const { data: settings, error, mutate } = useSWR<TeamSettings>("/api/admin/team", fetcher);

  // 前缀仅缩写部分可编辑（分隔符固定为「丨」，展示与拼接由系统处理）
  // 输入框初值取服务端前缀去掉尾部分隔符；服务端值变化时（保存后重新拉取）在渲染期同步，
  // 避免 effect 中 setState 造成的级联渲染
  const serverAbbr = settings ? prefixDisplayName(settings.teamPrefix) : "";
  const [syncedAbbr, setSyncedAbbr] = useState(serverAbbr);
  const [prefixAbbr, setPrefixAbbr] = useState(serverAbbr);
  if (serverAbbr !== syncedAbbr) {
    setSyncedAbbr(serverAbbr);
    setPrefixAbbr(serverAbbr);
  }

  const [savingPrefix, setSavingPrefix] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const handleSavePrefix = async () => {
    const trimmed = prefixAbbr.trim();
    if (trimmed.length > 12) {
      toast("战队缩写长度不能超过 12 个字符", "warning");
      return;
    }
    if (/\s/.test(trimmed)) {
      toast("战队缩写不能包含空白字符", "warning");
      return;
    }
    // 拼接固定分隔符得到完整前缀（服务端也会规范化，双保险）
    const fullPrefix = normalizeTeamPrefix(trimmed);
    const changed = fullPrefix !== settings?.teamPrefix;
    const displayName = trimmed || "无";
    const yes = await confirm({
      title: "修改战队名称前缀",
      message: changed
        ? `确定将前缀修改为「${fullPrefix || "（无前缀）"}」吗？\n\n所有存量用户的登录用户名将自动迁移为「${fullPrefix || "无前缀"}＋昵称」，队员需按新前缀登录。站点标题将显示为「${displayName}战队报名系统」。`
        : `前缀未变化，仅保存当前设置。`,
      danger: changed,
    });
    if (!yes) return;

    setSavingPrefix(true);
    // apiJson 不抛异常：断网时也能走到下面的复位与提示，按钮不会卡在「保存中…」
    const data = await apiJson<{ migrated: number }>("/api/admin/team", "PATCH", {
      teamPrefix: fullPrefix,
    });
    setSavingPrefix(false);
    if (data.ok) {
      toast(
        changed ? `已保存，迁移了 ${data.data.migrated} 个用户名` : "已保存",
        "success"
      );
      mutate();
      // 刷新服务端组件：侧边栏品牌名与标签页标题（站点名称）随之自动更新，
      // 无需手动刷新页面
      router.refresh();
    } else {
      toast(data.error || "保存失败", "error");
    }
  };

  const handleUploadIcon = async (file: File) => {
    // 客户端预校验（服务端仍会做魔数与尺寸校验）
    if (!file.name.toLowerCase().endsWith(".ico")) {
      toast("仅支持 .ico 文件", "warning");
      return;
    }
    if (file.size > 512 * 1024) {
      toast("图标文件不能超过 512KB", "warning");
      return;
    }
    const yes = await confirm({
      title: "上传战队图标",
      message: `确定将「${file.name}」设为战队图标吗？\n\n要求 32×32 的 .ico 文件，将应用于浏览器标签页、侧边栏与登录页图标。`,
    });
    if (!yes) return;

    setUploading(true);
    const formData = new FormData();
    formData.append("file", file);
    const data = await apiFetch("/api/admin/team", { method: "POST", body: formData });
    setUploading(false);
    if (data.ok) {
      toast("图标已更新", "success");
      mutate();
      // 刷新服务端组件：侧边栏图标与标签页图标（版本号变化）随之自动更新
      router.refresh();
    } else {
      toast(data.error || "上传失败", "error");
    }
    if (fileRef.current) fileRef.current.value = "";
  };

  const handleResetIcon = async () => {
    const yes = await confirm({
      title: "恢复默认图标",
      message: "确定恢复为系统默认图标吗？当前自定义图标将被删除。",
      danger: true,
    });
    if (!yes) return;
    const data = await apiFetch("/api/admin/team", { method: "DELETE" });
    if (data.ok) {
      toast("已恢复默认图标", "success");
      mutate();
      // 刷新服务端组件：侧边栏图标与标签页图标随之恢复默认
      router.refresh();
    } else {
      toast(data.error || "操作失败", "error");
    }
  };

  if (error && !settings) {
    return <ErrorState message={error.message || "加载失败"} onRetry={() => mutate()} />;
  }
  if (!settings) {
    return <Loading />;
  }

  return (
    <div style={{ maxWidth: 640, margin: "0 auto" }}>
      <h1 style={{ fontSize: 24, fontWeight: 600, marginBottom: 4 }}>战队管理</h1>
      <p style={{ fontSize: 13, color: "var(--md-sys-color-on-surface-variant)", marginBottom: 24 }}>
        战队名称前缀与战队图标为全局配置，影响登录用户名、站点标题与网页图标
      </p>

      {/* 前缀设置 */}
      <div className="md-card" style={{ padding: 20, marginBottom: 16 }}>
        <h2 style={{ fontSize: 15, fontWeight: 600, marginBottom: 12 }}>战队名称前缀</h2>
        <div style={{ display: "flex", gap: 8, alignItems: "flex-start" }}>
          <div className="md-field-group" style={{ flex: 1 }}>
            <input
              className="md-input"
              type="text"
              placeholder="战队缩写，留空 = 无前缀"
              aria-label="战队缩写"
              value={prefixAbbr}
              maxLength={12}
              // 分隔符由系统固定拼接，输入中不允许出现分隔符字符
              onChange={(e) => setPrefixAbbr(e.target.value.replace(/[丨|｜]/g, ""))}
            />
            {prefixAbbr.trim() && (
              // 固定分隔符：不可编辑（仅缩写部分可修改）
              <span className="md-field-suffix">{PREFIX_SEPARATOR}</span>
            )}
          </div>
          <button
            className="md-btn md-btn-filled"
            onClick={handleSavePrefix}
            disabled={savingPrefix}
          >
            {savingPrefix ? "保存中..." : "保存"}
          </button>
        </div>
        <p style={{ fontSize: 12, color: "var(--md-sys-color-on-surface-muted)", marginTop: 10, lineHeight: 1.7 }}>
          · 仅可修改战队缩写，分隔符「{PREFIX_SEPARATOR}」固定自动拼接、不可修改<br />
          · 用户名 = 前缀 + 昵称（如「{prefixAbbr.trim() ? `${prefixAbbr.trim()}${PREFIX_SEPARATOR}` : "无前缀"}＋昵称」），登录与注册均按此前缀拼接<br />
          · 修改后所有存量用户的用户名将自动迁移为新前缀 + 昵称，队员需按新前缀登录<br />
          · 站点标题显示为「{prefixAbbr.trim() || "战队"}报名系统」
        </p>
      </div>

      {/* 图标设置 */}
      <div className="md-card" style={{ padding: 20 }}>
        <h2 style={{ fontSize: 15, fontWeight: 600, marginBottom: 12 }}>战队图标</h2>
        <div style={{ display: "flex", gap: 20, alignItems: "center", flexWrap: "wrap" }}>
          {/* 预览：image-rendering: pixelated 放大 32×32 便于查看 */}
          <div
            style={{
              width: 64,
              height: 64,
              borderRadius: 8,
              border: "1px solid var(--md-sys-color-outline-variant)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              background: "var(--md-sys-state-layer-hover)",
              flexShrink: 0,
            }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={`/favicon.ico?v=${settings.iconVersion}`}
              alt="战队图标"
              width={48}
              height={48}
              style={{ imageRendering: "pixelated" }}
            />
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 8, flex: 1, minWidth: 220 }}>
            <div style={{ display: "flex", gap: 8 }}>
              <button
                className="md-btn md-btn-filled"
                onClick={() => fileRef.current?.click()}
                disabled={uploading}
              >
                {uploading ? "上传中..." : "上传图标"}
              </button>
              {settings.hasCustomIcon && (
                <button className="md-btn" onClick={handleResetIcon} disabled={uploading}>
                  恢复默认
                </button>
              )}
            </div>
            <p style={{ fontSize: 12, color: "var(--md-sys-color-on-surface-muted)", lineHeight: 1.7 }}>
              仅支持 32×32 的 .ico 文件（多尺寸 ICO 会被拒绝），应用于浏览器标签页图标
              {settings.hasCustomIcon ? "。当前使用自定义图标。" : "。当前使用默认图标。"}
            </p>
            <input
              ref={fileRef}
              type="file"
              accept=".ico"
              style={{ display: "none" }}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleUploadIcon(file);
              }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
