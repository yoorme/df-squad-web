"use client";

import Link from "next/link";
import { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import { createPortal } from "react-dom";
import type { ReactNode } from "react";

// ============ M3 导航项（navigation rail / navigation bar 共用） ============
// 活动指示器（胶囊）由外层容器的 CSS 控制：
//   · 桌面导航栏 → .app-rail-item / .nav-icon
//   · 移动导航条 → .md-navbar-item / .nav-icon
// 导航等待指示从 Link 状态读取，进度条通过 Portal 避开导航容器的裁切。

export type NavVariant = "rail" | "bar";

// 时间统计沿用原链接，入口和返回目标均属于公告。
export function isNavActive(pathname: string, href: string) {
  if (pathname === "/events/polls" || pathname.startsWith("/events/polls/")) return href === "/announcements";
  return pathname === href || pathname.startsWith(href + "/");
}

interface NavLinkProps {
  href: string;
  label: string;
  icon: ReactNode;
  badge?: number;
  variant: NavVariant;
}

export function NavLink({ href, label, icon, badge, variant }: NavLinkProps) {
  const pathname = usePathname();
  // 精确匹配或子路径匹配（如 /announcements/xxx 时「公告」仍高亮）
  const active = isNavActive(pathname, href);

  const className =
    variant === "rail"
      ? `app-rail-item${active ? " active" : ""}`
      : `md-navbar-item${active ? " active" : ""}`;

  return (
    <Link
      href={href}
      className={className}
      aria-current={active ? "page" : undefined}
      // M3 fade through：切换主导航属于「同一层级换内容」，不做方向性位移
      transitionTypes={["nav-fade"]}
    >
      <span className="nav-icon">
        {icon}
        <PendingDot />
        {!!badge && badge > 0 && (
          <span className="md-badge-count" aria-label={`${badge} 条未读`}>
            {badge > 99 ? "99+" : badge}
          </span>
        )}
      </span>
      <span>{label}</span>
      <NavProgressBar />
    </Link>
  );
}

// 导航项内的小转圈（必须位于 <Link> 内部才能读到 pending 状态）
function PendingDot() {
  const { pending } = useLinkStatus();
  if (!pending) return null;
  return <span className="md-nav-pending" aria-hidden />;
}

// 顶部 M3 线性进度条；Portal 到 body 以免受祖先 transform/filter 影响
function NavProgressBar() {
  const { pending } = useLinkStatus();
  if (!pending || typeof document === "undefined") return null;
  return createPortal(<div className="md-linear-progress" aria-hidden />, document.body);
}
