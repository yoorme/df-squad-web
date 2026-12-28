# 三角洲行动战队管理 · Web 与 API

[![Build & Release](https://github.com/yoorme/df-squad-web/actions/workflows/build-release.yml/badge.svg?branch=main)](https://github.com/yoorme/df-squad-web/actions/workflows/build-release.yml)
**Node.js 24+** · Next.js 16 · React 19 · TypeScript · Prisma 6 · PostgreSQL

[Android 客户端](https://github.com/yoorme/df-squad-app) · [队员使用说明](docs/App使用说明.md) · [部署与运维](docs/运维说明.md) · [推送配置](docs/JPush接入指南.md) · [下载服务端构建包](https://github.com/yoorme/df-squad-web/releases/download/latest/dist.tar.gz)

这里包含战队网站、管理后台和 Android 客户端使用的 API。队员可先投票选时间，管理员据此安排赛事。正式报名、替补和调队都在具体赛事中完成。

## 功能一览

| 页面 | 队员 | 管理员额外操作 |
| --- | --- | --- |
| 赛事 | 查看日历和我的赛程，报名分队、加入替补或取消报名 | 创建和编辑比赛，调整分队，批量管理替补，归档赛事 |
| 公告 | 阅读图文、留言，查看进行中的时间统计，投票或改票 | 在右下角发布公告和时间统计，编辑、结束统计或归档 |
| 成员 | 按昵称、职责、能力和擅长干员组合搜索 | 在管理后台维护账号、权限、邀请码和标签 |
| 我的 | 修改昵称、密码、个人标签与外观 | 在管理后台设置战队缩写与队徽 |

**时间统计**在公告页。点「仅显示时间统计」即可查看进行中和已结束的统计。管理员可添加 1 至 60 个候选时刻，支持只填日期，时间按北京时间显示。投票不会自动报名。比赛开赛时截止报名与取消。

## 本地启动

准备 Node.js 24 或更高版本，以及一个独立的 PostgreSQL 开发库。在 Bash 中执行以下命令。

```bash
git clone https://github.com/yoorme/df-squad-web.git
cd df-squad-web
cp .env.example .env
```

编辑 [环境变量示例](.env.example) 的本地副本 `.env`。把 `DATABASE_URL` 和 `DIRECT_URL` 指向开发库，直连时两者可相同。为 `AUTH_SECRET` 生成独立随机值，`NEXTAUTH_URL` 本地使用 `http://localhost:3000`。首次初始化前可设置战队缩写 `TEAM_PREFIX`。

```bash
npm ci
npx prisma generate
npx prisma migrate deploy
npm run seed
```

种子脚本写入初始标签和站点设置。**仅当数据库还没有用户时**，可用下列命令创建首位管理员。昵称不需要战队前缀，密码长度为 6 至 64 个字符。

```bash
read -r -s -p '管理员密码 ' ADMIN_PASSWORD
echo
ADMIN_NICKNAME=admin ADMIN_PASSWORD="$ADMIN_PASSWORD" npm run create-admin
unset ADMIN_PASSWORD
npm run dev
```

打开 [本地登录页](http://localhost:3000/login)，登录后在管理后台生成邀请码，队员即可注册。

## 验证与发布

| 目的 | 命令或入口 |
| --- | --- |
| 单元测试 | `node --import tsx --test src/lib/*.test.ts` |
| 类型与代码检查 | `npx tsc --noEmit` 和 `npm run lint` |
| 仅构建网站 | `npx next build` |
| 数据库集成测试 | [测试入口](tests/events.integration.test.ts) 需要独立的本地测试库和连接该库的本地服务 |
| Linux 部署与更新 | [安装、备份、更新和回退](docs/运维说明.md) |

> [!IMPORTANT]
> `npm run build` 会先运行数据库迁移和种子脚本。只验证编译时请用 `npx next build`。

[发布工作流](.github/workflows/build-release.yml) 在推送至 `main` 后构建 Linux standalone 包，更新 [latest](https://github.com/yoorme/df-squad-web/releases/tag/latest) 并创建按提交号命名的归档。服务器部署是单独的操作。

## 开发索引

- [应用页面](src/app/%28app%29) 和 [共用组件](src/components) 实现 Material 3 界面，手机使用底栏，宽屏使用侧栏。
- [API 路由](src/app/api) 同时服务网页和 Android。分页、时间统计与替补请求示例见 [接口说明](docs/接口说明.md)。
- [数据模型](prisma/schema.prisma)、[迁移](prisma/migrations) 和 [初始标签](prisma/seed.ts) 定义站点数据。
- [环境变量](.env.example)、[Docker Compose](docker-compose.yml) 和 [推送指南](docs/JPush接入指南.md) 供自托管时参考。

本项目供战队内部使用，未授予开源许可。
