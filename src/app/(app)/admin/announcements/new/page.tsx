"use client";

import { useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { BackLink } from "@/components/ui/BackLink";
import useSWR from "swr";
import { useToast } from "@/components/ui/Toast";
import dynamic from "next/dynamic";
import { fetcher } from "@/lib/fetcher";

// Markdown 渲染器按需加载（约 300KB）：仅在预览区或需要渲染时拉取
const Markdown = dynamic(
  () => import("@/components/ui/Markdown").then((m) => m.Markdown),
  {
    ssr: false,
    loading: () => <div className="md-skeleton" style={{ height: 120 }} aria-hidden />,
  },
);
import { apiFetch, apiJson } from "@/lib/client-api";
import { Loading, ErrorState } from "@/components/ui/StateView";
import { MaterialIcon } from "@/components/icons/MaterialIcon";

interface ImageItem { id?: string; path: string; }

const MAX_IMAGES = 20;

export default function AnnouncementEditorPage() {
  const params = useParams<{ id?: string }>();
  const router = useRouter();
  const toast = useToast();

  const isEdit = !!params.id;
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [images, setImages] = useState<ImageItem[]>([]);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [previewMode, setPreviewMode] = useState(false);
  const [deletingPath, setDeletingPath] = useState<string | null>(null);
  const [previewImg, setPreviewImg] = useState<string | null>(null);

  // 编辑模式：加载既有公告并播种表单（新建时不发请求，key 为 null）
  const {
    isLoading: loading,
    error: loadError,
    mutate: reload,
  } = useSWR<{
    title: string;
    contentMarkdown: string;
    images: ImageItem[];
  }>(isEdit ? `/api/announcements?mode=detail&id=${encodeURIComponent(params.id!)}` : null, fetcher, {
    onSuccess: (data) => {
      setTitle(data.title);
      setContent(data.contentMarkdown);
      setImages(data.images.map((img) => ({ id: img.id, path: img.path })));
    },
  });

  const handleUpload = async (files: FileList) => {
    if (files.length === 0) return;
    if (images.length + files.length > MAX_IMAGES) {
      toast(`最多 ${MAX_IMAGES} 张图片`, "warning");
      return;
    }
    setUploading(true);
    for (const file of Array.from(files)) {
      const formData = new FormData();
      formData.append("file", file);
      const data = await apiFetch<{ path: string }>("/api/upload", {
        method: "POST",
        body: formData,
      });
      if (data.ok) {
        const imgPath = data.data.path;
        setImages((prev) => [...prev, { path: imgPath }]);
        // 仅插入到 Markdown 内容（不再二次展示，避免重复）
        setContent((prev) => `${prev}\n\n![图片](${imgPath})\n`);
      } else {
        toast(data.error || `${file.name} 上传失败`, "error");
      }
    }
    setUploading(false);
  };

  // 复制图片的 Markdown 引用形式
  const handleCopyMarkdown = async (imgPath: string) => {
    const md = `![图片](${imgPath})`;
    try {
      await navigator.clipboard.writeText(md);
      toast("已复制：" + md, "success");
    } catch {
      // 降级：用临时 textarea
      const ta = document.createElement("textarea");
      ta.value = md;
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand("copy");
        toast("已复制：" + md, "success");
      } catch {
        toast("复制失败，请手动复制：" + md, "error");
      }
      document.body.removeChild(ta);
    }
  };

  // 从编辑器移除图片（仅本地 state，不删盘）
  // 保存时由后端 PATCH/POST 统一处理删盘（对比新旧 images/markdown）
  // 未保存离开：tmp 文件由 /admin/uploads 清理；正式文件保留（可能仍被其他公告引用）
  const handleDeleteImage = async (imgPath: string) => {
    setDeletingPath(imgPath);
    try {
      // 从 images 数组移除
      setImages((prev) => prev.filter((i) => i.path !== imgPath));
      // 从 markdown 移除该图片的所有引用行
      setContent((prev) => {
        const escaped = imgPath.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const re = new RegExp(`\\n*!\\[[^\\]]*\\]\\(${escaped}\\)\\n*`, "g");
        return prev.replace(re, "\n");
      });
      toast("已移除，保存公告后删除磁盘文件", "success");
    } finally {
      setDeletingPath(null);
    }
  };

  const handleSave = async () => {
    if (!title.trim()) {
      toast("标题不能为空", "warning");
      return;
    }
    if (!content.trim()) {
      toast("内容不能为空", "warning");
      return;
    }
    setSaving(true);
    const imagePaths = images.map((i) => i.path);
    // apiJson 不会抛异常：断网/非 JSON 响应时也能复位 saving 并给出提示
    if (isEdit) {
      const data = await apiJson("/api/announcements", "PATCH", {
        id: params.id,
        title: title.trim(),
        contentMarkdown: content,
        images: imagePaths,
      });
      setSaving(false);
      if (data.ok) {
        toast("保存成功", "success");
        router.push("/admin/announcements");
      } else {
        toast(data.error || "保存失败", "error");
      }
    } else {
      const data = await apiJson("/api/announcements", "POST", {
        title: title.trim(),
        contentMarkdown: content,
        images: imagePaths,
      });
      setSaving(false);
      if (data.ok) {
        toast("发布成功", "success");
        router.push("/admin/announcements");
      } else {
        toast(data.error || "发布失败", "error");
      }
    }
  };

  if (loading) {
    return <Loading />;
  }
  // 编辑模式下加载失败：不渲染空表单，避免误保存覆盖原内容
  if (isEdit && loadError) {
    return (
      <ErrorState message={loadError.message || "加载公告失败"} onRetry={() => reload()} />
    );
  }

  return (
    <div style={{ maxWidth: 880, margin: "0 auto" }}>
      <div style={{ marginBottom: 12 }}><BackLink href="/admin/announcements" label="返回公告管理" /></div>

      <h1 style={{ fontSize: 24, fontWeight: 600, marginBottom: 24 }}>{isEdit ? "编辑公告" : "发布公告"}</h1>

      <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
        {/* 标题 */}
        <div className="md-card" style={{ padding: 16 }}>
          <label className="md-label">标题</label>
          <input
            className="md-input"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="公告标题"
            style={{ fontSize: 16, fontWeight: 500 }}
          />
        </div>

        {/* 内容编辑 */}
        <div className="md-card" style={{ padding: 16 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
            <label className="md-label" style={{ margin: 0 }}>内容（Markdown）</label>
            <div className="md-segmented" role="group" aria-label="编辑/预览切换" style={{ height: 36 }}>
              <button
                type="button"
                data-selected={!previewMode}
                aria-pressed={!previewMode}
                onClick={() => setPreviewMode(false)}
                style={{ height: 36, padding: "0 14px", fontSize: 13 }}
              >
                编辑
              </button>
              <button
                type="button"
                data-selected={previewMode}
                aria-pressed={previewMode}
                onClick={() => setPreviewMode(true)}
                style={{ height: 36, padding: "0 14px", fontSize: 13 }}
              >
                预览
              </button>
            </div>
          </div>

          {previewMode ? (
            <div
              style={{
                minHeight: 300,
                padding: 16,
                background: "var(--md-sys-color-surface-container-high)",
                borderRadius: "var(--md-sys-shape-corner-medium)",
              }}
            >
              <Markdown content={content} />
            </div>
          ) : (
            <textarea
              className="md-input md-textarea"
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="支持 Markdown 语法..."
              style={{ minHeight: 320, fontFamily: "Consolas, monospace", fontSize: 13, lineHeight: 1.6 }}
            />
          )}
        </div>

        {/* 图片上传 */}
        <div className="md-card" style={{ padding: 16 }}>
          <label className="md-label">
            图片（最多 {MAX_IMAGES} 张，每张不超过 5MB；点击缩略图可预览，左上角复制 Markdown，右上角从编辑器移除）
          </label>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {images.map((img, idx) => (
              <div
                key={idx}
                style={{
                  position: "relative",
                  width: 80,
                  height: 80,
                  borderRadius: 6,
                  overflow: "hidden",
                  border: "1px solid var(--md-sys-color-outline-variant)",
                }}
              >
              {/* eslint-disable-next-line @next/next/no-img-element -- 上传图片尺寸不定，按容器裁切展示；next/image 需固定宽高且会重编码 */}
                <img
                  src={img.path}
                  alt=""
                  onClick={() => setPreviewImg(img.path)}
                  style={{ width: "100%", height: "100%", objectFit: "cover", cursor: "pointer" }}
                />
                {/* 左上角：复制 Markdown 按钮（上箭头图标） */}
                <button
                  onClick={() => handleCopyMarkdown(img.path)}
                  title="复制 Markdown 引用"
                  style={{
                    position: "absolute",
                    top: 2,
                    left: 2,
                    width: 20,
                    height: 20,
                    borderRadius: "50%",
                    border: "none",
                    background: "rgba(0,0,0,0.5)",
                    color: "white",
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <MaterialIcon name="arrow_upward" size={14} />
                </button>
                {/* 右上角：从编辑器移除按钮（叉号，清 markdown；保存公告时统一删盘） */}
                <button
                  onClick={() => handleDeleteImage(img.path)}
                  title="从编辑器移除（保存公告后删除磁盘文件）"
                  disabled={deletingPath === img.path}
                  style={{
                    position: "absolute",
                    top: 2,
                    right: 2,
                    width: 20,
                    height: 20,
                    borderRadius: "50%",
                    border: "none",
                    background: "rgba(0,0,0,0.5)",
                    color: "white",
                    cursor: deletingPath === img.path ? "not-allowed" : "pointer",
                    fontSize: 11,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  {deletingPath === img.path ? "…" : "✕"}
                </button>
              </div>
            ))}
            {images.length < MAX_IMAGES && (
              <label
                style={{
                  width: 80,
                  height: 80,
                  borderRadius: 6,
                  border: "2px dashed var(--md-sys-color-outline)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  cursor: "pointer",
                  color: "var(--md-sys-color-on-surface-muted)",
                  fontSize: 12,
                }}
              >
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  style={{ display: "none" }}
                  onChange={(e) => e.target.files && handleUpload(e.target.files)}
                  disabled={uploading}
                />
                {uploading ? "..." : "+ 上传"}
              </label>
            )}
          </div>
          <div style={{ marginTop: 8, fontSize: 12, color: "var(--md-sys-color-on-surface-muted)" }}>
            已上传 {images.length} / {MAX_IMAGES} 张
          </div>
        </div>

        {/* 操作按钮 */}
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
          <Link href="/admin/announcements" className="md-btn">取消</Link>
          <button className="md-btn md-btn-filled" onClick={handleSave} disabled={saving}>
            {saving ? "保存中..." : isEdit ? "保存修改" : "发布公告"}
          </button>
        </div>
      </div>

      {/* 图片预览弹层 */}
      {previewImg && (
        <div
          onClick={() => setPreviewImg(null)}
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,0.75)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 1000,
            cursor: "zoom-out",
            padding: 24,
          }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- 预览图为用户上传内容，尺寸不定 */}
          <img
            src={previewImg}
            alt="预览"
            onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: "100%", maxHeight: "100%", borderRadius: 8, objectFit: "contain" }}
          />
          <button
            onClick={() => setPreviewImg(null)}
            style={{
              position: "absolute",
              top: 16,
              right: 16,
              width: 36,
              height: 36,
              borderRadius: "50%",
              border: "none",
              background: "rgba(255,255,255,0.2)",
              color: "white",
              fontSize: 18,
              cursor: "pointer",
            }}
          >
            ✕
          </button>
        </div>
      )}
    </div>
  );
}
