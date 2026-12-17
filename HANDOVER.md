# 交接文档 · 网站端（df-squad-web）

> 更新：2026-12-17 · 配套 App 仓库：`df-squad-app`（见其 `HANDOVER.md`）
> 运维细节另见 `docs/运维说明.md`。

## 1. 项目概览

- **项目**：三角洲行动战队赛事报名系统（网页端 + App 后端 API），单站点 **MMR**。
  - 历史：曾有多站点 MMR / RnSt / YFD；YFD 已永久停用（保留数据），RnSt 已于 2026-12-17 因战队解散**完全删除**。
- **仓库**：`https://github.com/yoorme/df-squad-web`，默认分支 `main`。
- **技术栈**：Next.js 16.2.12（App Router / Turbopack，`output: "standalone"`）、React 19.2、Tailwind CSS v4、
  Prisma 6.19 + PostgreSQL 18、NextAuth v5（凭据登录，JWT 会话）、jose（App Bearer Token）、
  极光 JPush（推送）、`@material/material-color-utilities`（从战队图标取色生成 M3 主题）。
- **设计系统**：Material Design 3 全套令牌（`src/app/globals.css`）：色彩角色 / 字阶 / 形状 / 高度 / 动效 / 状态层；
  移动端 **M3 Expressive 悬浮胶囊底栏**；桌面端 navigation rail；
  `<ViewTransition>` 路由转场（shared axis X / fade through / 共享元素 morph，`next.config.ts` 的 `experimental.viewTransition`）。
- **命名**：全站使用 M3 语义命名（`--md-sys-*` 令牌、`md-*` 类名）；旧的 `win-*` 兼容层已于 2026-12-17 移除。

## 2. 目录与关键文件

| 路径 | 说明 |
|---|---|
| `src/app/globals.css` | MD3 设计系统（令牌、按钮/输入/芯片/导航/对话框/snackbar/进度/骨架/列表/Markdown/页面转场/应用骨架） |
| `src/app/layout.tsx` | 根布局：`force-dynamic`、主题取色引导脚本（首屏前应用缓存变量）、`<ThemeFromIcon>` |
| `src/app/(app)/layout.tsx` | 登录壳：`getSessionUser()` 鉴权、未读红点（公告/赛事）、站点设置 → `AppShell` |
| `src/components/layout/AppShell.tsx` | 桌面导航栏 / 移动顶栏 + 悬浮底栏 / FAB「队员」 / `<ViewTransition>` 转场 |
| `src/components/layout/NavLink.tsx` | 导航项（`useLinkStatus` 待定小圆点 + 顶部 `md-linear-progress`） |
| `src/components/theme/ThemeFromIcon.tsx` | 从 `/favicon.ico` 取色（QuantizerCelebi + Score → Hct → `SchemeTonalSpot`）写 CSS 变量；localStorage 缓存 `squad-theme-vars`（按 `iconVersion` 失效）；取色库动态 import，**缓存命中不加载**，首次取色在 `requestIdleCallback` |
| `src/components/icons/MaterialIcon.tsx` | 内联 Material Icons（filled 路径） |
| `src/components/ui/` | `StateView`（Loading/ErrorState/Empty/Skeleton*）、`Toast`（snackbar）、`Modal`、`PageHeader`、`SegmentedFilter`、`BackLink`、`ConfirmProvider`、`Markdown`（`next/dynamic` 按需） |
| `src/components/events/{AssignView,TagEditor}.tsx` | 管理端赛事分配（@dnd-kit 拖拽）/ 标签选择；在 `admin/events` 中改为 `next/dynamic` 按需加载 |
| `src/app/(app)/{announcements,events,members,me,admin}/**` | 业务页面（客户端组件 + SWR） |
| `src/app/login/`、`src/app/register/` | 登录 / 邀请码注册（`LoginForm` / `RegisterForm`） |
| `src/app/api/**` | API 路由（见 §5） |
| `src/lib/` | `auth-server.ts`（会话 + App token）、`push.ts`（JPush + 设备查询）、`client-api.ts`（`apiFetch`/`apiJson`）、`fetcher.ts`、`event-title-sync.ts`、`site-settings.ts`、`constants.ts`（`PREFIX_SEPARATOR = "丨"`、`formatDateTime`）、`default-icon.ts` 等 |
| `prisma/schema.prisma` + `prisma/migrations` | 数据模型（25 张表）：User / SiteSetting / Event / Squad / Registration / Announcement / Device / NotificationSetting / PushLog 等 |
| `install.sh` / `update.sh` | 线上的安装 / 更新脚本（systemd 路径；`--update-all` 遍历 `instances/*/`） |
| `deploy.sh` / `docker-compose.yml` / `Dockerfile` | Docker 部署模板（线上未用） |
| `.github/workflows/build-release.yml` | push `main` → 构建 → 更新 Release `latest` 的 `dist.tar.gz` |
| `docs/运维说明.md` | 服务器运维主文档（新/旧服务器、备份、内存优化、故障排查） |
| `docs/JPush接入指南.md`、`docs/App使用说明.md` | JPush 配置、App 使用说明 |

## 3. 服务器与部署

### 3.1 新服务器（当前线上）：`20.249.59.63`（Azure 首尔）

- **登录**：`ssh -i ~/.ssh/server_key.pem azureuser@20.249.59.63`（`azureuser` 有 sudo 免密）
- **规格**：Ubuntu 22.04，2 vCPU / 892MB RAM / 62GB 盘，时区 **UTC**；2GB swap
- **软件**：Node v24.24（NodeSource，`/usr/bin/node`）；PostgreSQL 18.7（PGDG，仅监听 127.0.0.1:5432；
  `shared_buffers=64MB`、`work_mem=2MB`、`effective_cache_size=256MB`、`max_connections=30`）；无 Docker
- **数据库**：库 `mmr`、角色 `mmr`（owner）；密码在 `/root/.dbpass-mmr`（已写入 `.env`）
- **共享运行时** `/opt/squad-signup/`（全局，不按站点命名）：
  `standalone/`（Next standalone 产物，BUILD_ID 在 `.next/BUILD_ID`）、`prisma/`、`node_modules/`（迁移用 prisma/tsx/bcryptjs）、
  `install.sh`、`update.sh`、`.deploy.conf`（`INSTALL_DIR` / `BRANCH` / `MIRROR_URL`）
- **实例 `mmr`**：`/opt/squad-signup/instances/mmr/.env`（chmod 600 root）+ `instances/mmr/uploads/`
- **systemd**：
  - `squad-signup-mmr.service`：`EnvironmentFile=/opt/squad-signup/instances/mmr/.env`，
    `ExecStart=/usr/bin/node /opt/squad-signup/standalone/server.js`，`User=root`
    - drop-in `squad-signup-mmr.service.d/node-memory.conf`：
      `Environment="NODE_OPTIONS=--max-old-space-size=160 --max-semi-space-size=8"`、`NEXT_TELEMETRY_DISABLED=1`
    - drop-in `squad-signup-mmr.service.d/memory.conf`：`MemoryHigh=160M`、`MemoryMax=320M`
  - `squad-notify-mmr.service`（oneshot）+ `squad-notify-mmr.timer`（每分钟）：
    `curl -fsS -m 50 -H "x-cron-secret: $CRON_SECRET" http://127.0.0.1:3000/api/notifications/tick`
- **备份**：`/etc/cron.d/squad-db-backup` —— 每日 **19:17 UTC（= 北京 03:17）**
  `runuser -u postgres -- pg_dump --no-owner --no-privileges mmr | gzip > /opt/backups/squad/mmr-$(date +\%F).sql.gz`；
  20:20 UTC 清理 7 天前文件。
- **端口**：Azure NSG 已放行入站 TCP **3000**（`http://20.249.59.63:3000`）；80/443 未放行、无域名/HTTPS。
- **更新部署**：
  ```bash
  ssh -i ~/.ssh/server_key.pem azureuser@20.249.59.63 \
    "sudo bash -c 'unset SUDO_USER; cd /opt/squad-signup && bash update.sh'"
  ```
  > ⚠️ 必须 `unset SUDO_USER`：`setup_systemd` 用 `run_user()`（优先 `SUDO_USER`）重写 unit 的 `User=`，
  > 不清理会把 `User=root` 改写成 `azureuser`。drop-in 目录（`*.service.d/`）不受重写影响。
- **`.env` 关键变量**（`instances/mmr/.env`）：
  | 变量 | 值/说明 |
  |---|---|
  | `DATABASE_URL` / `DIRECT_URL` | `postgresql://mmr:<pwd>@127.0.0.1:5432/mmr?schema=public` |
  | `AUTH_SECRET` | 会话/App token 签名（沿用旧机值，App 已签发 token 不失效） |
  | `CRON_SECRET` | 通知 tick 的 `x-cron-secret` |
  | `NEXTAUTH_URL` | `http://20.249.59.63:3000` |
  | `AUTH_TRUST_HOST` / `TRUST_PROXY` | `'true'` / `'false'`（无反代时必须 false，防伪造头绕过限流） |
  | `AUTH_COOKIE_NAME` | `mmr_session`（新命名；旧机为 `squad_signup_session`） |
  | `PORT` / `TEAM_PREFIX` | `3000` / `MMR` |
  | `UPLOAD_DIR` | `/opt/squad-signup/instances/mmr/uploads` |
  | `JPUSH_APPKEY` / `JPUSH_MASTER_SECRET` | 极光推送（未配置则推送静默关闭） |
  | `THEME_FROM_ICON` | 可选，`off` 时回退静态蓝色主题 |

### 3.2 旧服务器（仍在线，待下线）：`121.196.195.27`（阿里云）

- 仍跑旧构建的 MMR：`squad-signup.service`（`/opt/squad-signup/.env`，库 `mmr` 在 1Panel 容器 `1Panel-postgresql-EplD`，
  Cookie `squad_signup_session`）、`squad-notify.timer`、每日 03:17 备份 cron。
- YFD：已停用并 mask（`instances.disabled/shuishangyue`，库 `shuishangyue` 保留）；RnSt：2026-12-17 完全删除。
- ⚠️ 旧 IP `121.196.195.27:3000` 仍有网页书签流量，会写旧库 → 与新机数据分叉。计划：切流完成后停用/下线旧机。

### 3.3 CI / 发布流程

1. `git push origin main` → GitHub Actions（`.github/workflows/build-release.yml`）构建并原地更新 Release `latest` 的 `dist.tar.gz`。
2. 服务器 `update.sh`：从 `latest` 下载（按吞吐自动选镜像源，`.deploy.conf` 的 `MIRROR_URL` 可指定，空 = 自动）→
   解压到 `/opt/squad-signup`（standalone + prisma）→ 逐实例 `prisma migrate deploy` → 重写 systemd unit → 重启。
3. 验证：`systemctl is-active squad-signup-mmr squad-notify-mmr.timer`；`curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:3000/login` → 200。

### 3.4 内存优化要点（2026-12-17）

- `next.config.ts`：`cacheMaxMemorySize: 0`（全站动态渲染，关闭默认 50MB 的进程内数据缓存；**构建时固化，需重新部署生效**）。
- systemd drop-in：V8 参数（见 §3.1）+ `MemoryHigh/MemoryMax`；实测 MMR 155.7 → 71MB（现空闲 ~50MB）。
- ⚠️ `--optimize-for-size` **不在 `NODE_OPTIONS` 白名单**，写进去 node 启动即退出（重启循环）；需要时只能放到 unit 的 `ExecStart`。

## 4. 鉴权与数据要点

- **Web**：NextAuth v5 Credentials；登录名 = `TEAM_PREFIX + 昵称`（分隔符 `丨`，`PREFIX_SEPARATOR`）；
  JWT 会话 Cookie（`AUTH_COOKIE_NAME`）；`tokenVersion` 在改密/管理员重置后使旧会话与 App token 立即失效。
- **App**：`POST /api/auth/app-login` `{ username, password }` → `{ token, expiresIn(30天), user:{ id, username, nickname, role, ... } }`；
  Bearer token 由 jose 签发（issuer `squad-signup-app`，`tokenVersion` 校验）。
- **限流**：内存 rateLimit；`TRUST_PROXY=false` 时忽略 X-Forwarded-For。
- **上传**：`POST /api/upload`（≤5MB）；文件存 `UPLOAD_DIR`，由 `/uploads/[...path]` 提供。
- **站点图标**：`/favicon.ico`（管理后台上传，`iconUpdatedAt` 版本号拼 `?v=` 破缓存），同时是 M3 主题的种子色。

## 5. 接口与推送 / 设备契约

### 5.1 API 路由（`/api/...`）

| 分组 | 路由 |
|---|---|
| 认证 | `auth/[...nextauth]`、`auth/app-login`、`auth/register`（邀请码注册） |
| 公告 | `announcements`（列表/详情/新建等）、`announcements/comments` |
| 赛事 | `events`、`events/register`、`events/assign`、`events/manage` |
| 队员/选项 | `members`、`members/[id]`、`tags`、`options` |
| 我的 | `me`、`me/devices`、`me/notifications`、`me/verify-password` |
| 管理 | `admin/announcements`、`admin/invitations`、`admin/tags`、`admin/team`、`admin/uploads`、`admin/users` |
| 其它 | `upload`、`notifications/tick`（定时器，`x-cron-secret`）、`uploads/[...path]`、`/favicon.ico` |

### 5.2 推送载荷（JPush `extras`，App 深链按此解析）

```ts
type PushExtras = {
  type: "NEW_EVENT" | "EVENT_REMINDER" | "NEW_ANNOUNCEMENT";
  eventId?: string;        // NEW_EVENT / EVENT_REMINDER
  announcementId?: string; // NEW_ANNOUNCEMENT
};
```

- `NEW_EVENT`：新赛事发布（`extras.eventId`）；去重 `PushLog.dedupKey = new_event:<id>`
- `NEW_ANNOUNCEMENT`：新公告（`extras.announcementId`）；去重 `new_announcement:<id>`
- `EVENT_REMINDER`：赛前提醒。`/api/notifications/tick` 每分钟扫描未来 24h 内开赛的 `UPCOMING` 赛事，
  按每位报名用户的 `NotificationSetting` 提前量（≤120 分钟）到点推送；按 `<eventId>:<lead>:<minutesLeft>` 记账去重（只记实际送达用户）

### 5.3 设备注册 / 活跃规则

- `POST /api/me/devices` 体 `{ registrationId, platform?, model?, appVersion? }`
  → 按 `(userId, registrationId)` upsert，并把 `enabled=true`、`lastSeenAt=now`（App 每次轮询重注册即可自愈）
- `DELETE /api/me/devices?registrationId=...` 解绑
- 服务端规则（`src/lib/push.ts`）：
  - 仅向 `enabled=true` 且 `lastSeenAt >= now-30d`（`DEVICE_ACTIVE_DAYS = 30`）的设备推送
  - tick 会把超 30 天不活跃的设备 `enabled=false`
  - 改密（`/api/me`）或管理员重置密码（`/api/admin/users`）会把该用户所有设备 `enabled=false`

## 6. 近期变更（2026-12）

- **12-17**
  - 内存优化：`cacheMaxMemorySize: 0` + systemd V8 参数/内存上限（已部署）。
  - 数据库/用户更名：旧机 `squad_signup`/`user_YiXQ7r` → `mmr`/`mmr`（表与枚举归属同步转移；备份 cron 已改）。
  - **RnSt 完全删除**（战队解散）：旧机/新机的服务与定时器、`instances/rnst`、库与角色 `rnst`、备份、cron 行；文档已更新。
  - **新服务器 20.249.59.63 上线**：Node 24 + PostgreSQL 18（低内存参数）+ 2GB swap；`instances/mmr` 命名；
    `squad-signup-mmr.service` + drop-in + `squad-notify-mmr.timer` + 备份 cron；NSG 放行 TCP 3000。
  - **网页端 MD3 重构**（`74b515a`）：清除 `win-*` 兼容层 → M3 语义类名/令牌；移动端 M3 Expressive 悬浮胶囊底栏；
    性能：ThemeFromIcon 缓存命中不加载取色库（~100KB、idle 调度）、Markdown 按需（~312KB）、AssignView/TagEditor 按需（@dnd-kit）；
    每路由初始客户端 chunk ≈ 113–124KB（不含 Next 运行时）。
  - App 端：绑定 `http://20.249.59.63:3000`（`Session.kt` + `network_security_config.xml`）；移除 RnSt 入口；推送 9 个提交。
  - 旧机/新机/本地缓存清理 + 本文档。
- **更早（12 月前）**：MD3 设计系统重写与 `<ViewTransition>` 转场；从图标取色主题；开放重定向/`tokenVersion`/限流/报名竞态等修复；
  推送设备生命周期修复（30 天活跃窗口、改密禁用）；YFD 永久停用；仓库改名 `df-squad-web`；RnSt 曾上线（已删）。

## 7. 已知问题 / 待办

- [ ] **旧服务器仍在线且为旧构建**，网页旧 IP 访问会写旧库（数据分叉）→ 切流后停用旧机（`squad-signup.service`、`squad-notify.timer`、旧备份 cron）。
- [ ] 无域名 / 无 HTTPS（仅 `http://20.249.59.63:3000`）。上域名/反代时：`TRUST_PROXY=true`、`NEXTAUTH_URL` 改域名、开 80/443。
- [ ] `update.sh` 需要 `unset SUDO_USER`（见 §3.1）—— 建议把该清理逻辑写进脚本（未做）。
- [ ] 低优先清理：`deploy/update-instances.sh`、`docs/JPush接入指南.md` 里还有旧 YFD 示例；README 中 `cd squad-signup` 等旧部署目录名。
- [ ] `deploy.sh` / `docker-compose.yml` 默认值已同步 `mmr` 但容器名仍是 `squad-signup-*`。
- 说明：管理员改密/重置会禁用该用户全部推送设备（设计如此）；App 下次登录轮询会重新注册。

## 8. 与 App 端协作约定

- App 仓库 `df-squad-app`（另见其 `HANDOVER.md`）；同一台机器上的 Claude 会话通过跨会话消息协作。
- 站点：单站点 `mmr`，baseUrl **`http://20.249.59.63:3000`**；`rnst`/`yfd` 已退役，仅保留在 App 的 `Servers.RETIRED` 映射用于升级提示。
- 推送深链：extras `{ type, eventId | announcementId }`，`type ∈ NEW_EVENT | NEW_ANNOUNCEMENT | EVENT_REMINDER`。
- 设备：App 轮询时重复 `POST /api/me/devices` 自愈；`401`（tokenVersion 变化/过期）→ App 清会话重新登录。
- App 改 baseUrl 需同步改 `Session.kt` 的 `Servers.ALL` 与 `res/xml/network_security_config.xml`（明文域名白名单）。
- 视觉一致性：网站 M3 形状令牌与 App 同值（4/8/12/16/28）；主题色都是从战队图标取色；移动端悬浮胶囊底栏两端一致。
- **接口/字段变更前先同步对方**（本项目接口无版本号，App 与网站同步发布）。
