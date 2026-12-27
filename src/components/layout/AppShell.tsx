"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ViewTransition, type ReactNode } from "react";
import { AppearanceButton } from "@/components/theme/ThemeFromIcon";
import { isNavActive, NavLink } from "./NavLink";
import { MaterialIcon } from "@/components/icons/MaterialIcon";

interface NavItem {
  href: string;
  label: string;
  icon: ReactNode;
  badge?: number;
}

interface AppShellProps {
  children: ReactNode;
  // 导航项由 (app)/layout.tsx 统一构造（含未读角标），此处不再提供默认值
  navItems: NavItem[];
  showAdmin?: boolean;
  // 图标版本号（iconUpdatedAt 时间戳）：拼在 /favicon.ico?v= 后，
  // 管理员更换图标后刷新页面即可看到新图标（绕过浏览器缓存）
  iconVersion?: number;
  // 战队展示名（前缀去掉分隔符，如 "XX丨" → "XX"）：拼入侧边栏品牌名，
  // 修改前缀后随 (app)/layout 重新渲染自动更新
  teamDisplayName?: string;
}

export function AppShell({ children, navItems, showAdmin, iconVersion, teamDisplayName }: AppShellProps) {
  const pathname = usePathname();
  const isAdmin = pathname.startsWith("/admin");
  const activeIndex = navItems.findIndex(it => isNavActive(pathname, it.href));
  const brand = (
    <Link className="squad-brand" href="/events" aria-label={`${teamDisplayName} 战队赛事`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`/favicon.ico?v=${iconVersion ?? 0}`} alt="" width={40} height={40} />
      <span><strong translate="no">{teamDisplayName} 战队</strong><small>三角洲行动</small></span>
    </Link>
  );

  return (
    <div className="app-frame">
      <a className="skip-link md-btn md-btn-filled" href="#main-content">跳到主要内容</a>
      <aside className="app-rail" aria-label="战队导航栏">
        {brand}
        <nav aria-label="主导航">
          {navItems.map(item => <NavLink key={item.href} {...item} variant="rail" />)}
          {showAdmin && <>
            <hr/>
            <NavLink href="/admin" label="管理" icon={<MaterialIcon name="settings" />} variant="rail"/>
          </>}
        </nav>
        <AppearanceButton label />
      </aside>
      <div className="app-column">
        <header className="app-bar">
          {brand}
          <div>
            {showAdmin && <Link href="/admin" title="管理后台" aria-label="管理后台"
              aria-current={isAdmin ? "page" : undefined}
              className="md-icon-btn" transitionTypes={["nav-fade"]}>
              <MaterialIcon name="settings" size={22}/>
            </Link>}
            {pathname !== "/me" && <AppearanceButton />}
          </div>
        </header>
        <main className="app-main" id="main-content" tabIndex={-1}>
          <ViewTransition key={pathname}
            default="none"
            enter={{ "nav-forward": "md-nav-forward", "nav-back": "md-nav-back", default: "md-fade-through" }}
            exit={{ "nav-forward": "md-nav-forward", "nav-back": "md-nav-back", default: "md-fade-through" }}>
            <div className="route-view">{children}</div>
          </ViewTransition>
        </main>
      </div>
      <nav className="app-navbar" aria-label="主导航">
        <span className="app-navbar-pill" aria-hidden
          style={{ width: `${100 / navItems.length}%`, transform: `translateX(${Math.max(0, activeIndex)*100}%)`, opacity: activeIndex < 0 ? 0 : 1 }}/>
        {navItems.map(item => <NavLink key={item.href} {...item} variant="bar" />)}
      </nav>
    </div>
  );
}
