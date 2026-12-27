"use client";

import { useState } from "react";
import { BackLink } from "@/components/ui/BackLink";
import useSWR from "swr";
import { useToast } from "@/components/ui/Toast";
import { useConfirm } from "@/components/ui/ConfirmProvider";
import { Modal } from "@/components/ui/Modal";
import { formatDateTime } from "@/lib/constants";
import { fetcher } from "@/lib/fetcher";
import { apiFetch, apiJson } from "@/lib/client-api";
import { SkeletonList, ErrorState, Empty } from "@/components/ui/StateView";

interface Invitation {
  id: string;
  code: string;
  maxUses: number;
  usedCount: number;
  remaining: number;
  createdAt: string;
  createdBy: { username: string; nickname: string };
}

export default function AdminInvitationsPage() {
  const toast = useToast();
  const confirm = useConfirm();

  const [createOpen, setCreateOpen] = useState(false);
  const [maxUses, setMaxUses] = useState("10");
  const [creating, setCreating] = useState(false);

  const { data, error, isLoading, mutate } = useSWR<Invitation[]>(
    "/api/admin/invitations",
    fetcher
  );
  const items = data ?? [];

  const handleCreate = async () => {
    const num = Number(maxUses);
    if (maxUses === "" || !Number.isInteger(num) || num <= 0) {
      toast("次数必须是非空正整数", "warning");
      return;
    }
    setCreating(true);
    const data = await apiJson("/api/admin/invitations", "POST", { maxUses: num });
    setCreating(false);
    if (data.ok) {
      toast("邀请码已生成", "success");
      setCreateOpen(false);
      mutate();
    } else {
      toast(data.error || "生成失败", "error");
    }
  };

  const handleDelete = async (item: Invitation) => {
    const yes = await confirm({
      title: "删除邀请码",
      message: `确定要删除邀请码「${item.code}」吗？删除后该码将无法用于注册。`,
      danger: true,
    });
    if (!yes) return;
    const data = await apiFetch(`/api/admin/invitations?id=${item.id}`, { method: "DELETE" });
    if (data.ok) {
      toast("已删除", "success");
      mutate();
    } else {
      toast(data.error || "删除失败", "error");
    }
  };

  // 复制邀请码到剪贴板：优先使用 Clipboard API，失败则降级到 execCommand 兼容非安全上下文（HTTP）
  const handleCopy = async (code: string) => {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(code);
      } else {
        // 降级方案：临时 textarea + execCommand('copy')
        const textarea = document.createElement("textarea");
        textarea.value = code;
        textarea.style.position = "fixed";
        textarea.style.opacity = "0";
        document.body.appendChild(textarea);
        textarea.focus();
        textarea.select();
        const ok = document.execCommand("copy");
        document.body.removeChild(textarea);
        if (!ok) throw new Error("execCommand failed");
      }
      toast("已复制", "success");
    } catch {
      toast("复制失败，请手动复制", "error");
    }
  };

  return (
    <div style={{ maxWidth: 880, margin: "0 auto" }}>
      <div style={{ marginBottom: 12 }}><BackLink href="/admin" label="返回管理首页" /></div>

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", flexWrap: "wrap", gap: 12, marginBottom: 24 }}>
        <div>
          <h1 style={{ fontSize: 24, fontWeight: 600, marginBottom: 4 }}>邀请码管理</h1>
          <p style={{ fontSize: 13, color: "var(--md-sys-color-on-surface-variant)" }}>
            生成邀请码供新队员注册
          </p>
        </div>
        <button className="md-btn md-btn-filled" onClick={() => setCreateOpen(true)}>+ 生成邀请码</button>
      </div>

      {isLoading && !data ? (
        <SkeletonList count={4} />
      ) : error && !data ? (
        <ErrorState message={error.message || "加载失败"} onRetry={() => mutate()} />
      ) : items.length === 0 ? (
        <Empty text="暂无邀请码" />
      ) : (
        <div className="md-card" style={{ overflow: "hidden" }}>
          {items.map((item, idx) => (
            <div
              key={item.id}
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                padding: "14px 16px",
                borderBottom: idx === items.length - 1 ? "none" : "1px solid var(--md-sys-color-outline-variant)",
                flexWrap: "wrap",
                gap: 8,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 12, flex: 1, minWidth: 0, flexWrap: "wrap" }}>
                <code
                  style={{
                    fontFamily: "Consolas, monospace",
                    fontSize: 16,
                    fontWeight: 600,
                    letterSpacing: 1,
                    padding: "4px 10px",
                    background: "var(--md-sys-state-layer-hover)",
                    borderRadius: 4,
                    cursor: "pointer",
                  }}
                  onClick={() => handleCopy(item.code)}
                  title="点击复制"
                >
                  {item.code}
                </code>
                <span style={{ fontSize: 12, color: "var(--md-sys-color-on-surface-variant)" }}>
                  {item.usedCount}/{item.maxUses} 已用
                </span>
                {item.remaining > 0 ? (
                  <span className="md-chip" style={{ fontSize: 11, background: "var(--md-sys-color-secondary-container)", color: "var(--md-sys-color-success)", borderColor: "var(--md-sys-color-success)" }}>
                    剩 {item.remaining}
                  </span>
                ) : (
                  <span className="md-chip" style={{ fontSize: 11, background: "rgba(209,52,56,0.1)", color: "var(--md-sys-color-error)", borderColor: "var(--md-sys-color-error)" }}>
                    已用尽
                  </span>
                )}
                <span style={{ fontSize: 11, color: "var(--md-sys-color-on-surface-muted)" }}>
                  {item.createdBy.username} · {formatDateTime(item.createdAt)}
                </span>
              </div>
              <div style={{ display: "flex", gap: 8, flexShrink: 0 }}>
                <button className="md-btn" style={{ fontSize: 12, padding: "4px 10px", minHeight: 28 }} onClick={() => handleCopy(item.code)}>
                  复制
                </button>
                <button className="md-btn" style={{ fontSize: 12, padding: "4px 10px", minHeight: 28, color: "var(--md-sys-color-error)" }} onClick={() => handleDelete(item)}>
                  删除
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="生成邀请码"
        footer={
          <>
            <button className="md-btn" onClick={() => setCreateOpen(false)}>取消</button>
            <button className="md-btn md-btn-filled" onClick={handleCreate} disabled={creating}>
              {creating ? "生成中..." : "生成"}
            </button>
          </>
        }
      >
        <div>
          <label className="md-label" htmlFor="uses">可用次数</label>
          <input id="uses"
            className="md-input"
            type="number"
            min={1}
            value={maxUses}
            onChange={(e) => setMaxUses(e.target.value)}
            autoFocus
          />
          <p style={{ fontSize: 12, color: "var(--md-sys-color-on-surface-muted)", marginTop: 8 }}>
            每位新队员注册时消耗 1 次，次数用尽后邀请码失效。
          </p>
        </div>
      </Modal>
    </div>
  );
}
