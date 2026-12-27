import type { Metadata, Viewport } from "next";
import { SessionProvider } from "next-auth/react";
import { ToastProvider } from "@/components/ui/Toast";
import { ConfirmProvider } from "@/components/ui/ConfirmProvider";
import { ThemeFromIcon } from "@/components/theme/ThemeFromIcon";
import { getSiteSettings } from "@/lib/site-settings";
import { prefixDisplayName } from "@/lib/constants";
import "./globals.css";
import "./material.css";
import "./workspace.css";

// 全站动态渲染：站点标题依赖数据库中的战队前缀，
// 且避免构建期（GitHub Actions 无数据库连接）预渲染访问数据库
export const dynamic = "force-dynamic";

// 浏览器地址栏/状态栏配色跟随背景色（与 App 的 background 角色一致）
export const viewport: Viewport = {
  themeColor: "#f5f6fa",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export async function generateMetadata(): Promise<Metadata> {
  const { teamPrefix, iconUpdatedAt } = await getSiteSettings();
  const displayName = prefixDisplayName(teamPrefix);
  return {
    title: `${displayName}战队报名系统`,
    description: "三角洲行动战队内部赛事报名系统",
    // 标签页图标带版本号（iconUpdatedAt）：更换图标后 URL 变化，
    // 浏览器强制重新拉取，修复「刷新网页图标不生效」的缓存问题
    icons: { icon: `/favicon.ico?v=${iconUpdatedAt?.getTime() ?? 0}` },
  };
}

// 首屏前置脚本：把上次算好的图标取色主题在首次绘制前套用，
// 避免「先显示静态配色、取色完成后再跳变」的闪烁。
// 仅读取 localStorage 中已生成好的变量（纯本机数据，无注入面）。
function themeBootstrapScript(version: number, fromIcon: boolean) {
  return `(function(){
    var root=document.documentElement,p={},cache;
    try{p=JSON.parse(localStorage.getItem("mmr-appearance"))||{};
        cache=JSON.parse(localStorage.getItem("squad-theme-vars"))}catch(e){}
    var mode=p.mode==="light"||p.mode==="dark"?p.mode:matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";
    root.dataset.mode=mode;
    root.dataset.dock=p.docked?"true":"false";
    var key=p.color||"${fromIcon ? "team" : "classic"}";
    if(cache&&cache.v===${version}&&(cache.color||"team")===key&&(key!=="team"||${fromIcon})){
       var vars=cache.vars?.[mode];
       for(var k in vars)if(/^--md-sys-color-[a-z-]+$/.test(k)&&/^#[0-9a-f]{6}$/i.test(vars[k]))root.style.setProperty(k,vars[k]);
    }
  })();`;
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const { iconUpdatedAt } = await getSiteSettings();
  const iconVersion = iconUpdatedAt?.getTime() ?? 0;
  // 开关（运行时读环境变量，无需重新构建）：THEME_FROM_ICON=off 可关闭取色，
  // 回退到 globals.css 中的静态配色
  const themeFromIcon = process.env.THEME_FROM_ICON !== "off";

  return (
    <html lang="zh-CN" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeBootstrapScript(iconVersion, themeFromIcon) }} />
      </head>
      <body>
        <ThemeFromIcon iconVersion={iconVersion} fromIcon={themeFromIcon}>
          <SessionProvider>
            <ToastProvider>
              <ConfirmProvider>{children}</ConfirmProvider>
            </ToastProvider>
          </SessionProvider>
        </ThemeFromIcon>
      </body>
    </html>
  );
}
