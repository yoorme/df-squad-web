"use client";

import type { ReactNode } from "react";

// 页面标题区（M3 headline-small + body-small 说明 + 右侧操作/筛选）
// 统一各列表页/详情页的标题排版，避免每页重复 inline 样式

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="md-page-header">
      <div>
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {actions && <div className="header-tools">{actions}</div>}
    </header>
  );
}
