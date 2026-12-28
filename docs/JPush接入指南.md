# Android 通知与 JPush 配置

[返回首页](../README.md) · [部署与运维](运维说明.md) · [Android 客户端](https://github.com/yoorme/df-squad-app)

客户端已集成极光 SDK。新赛事和新公告由服务端在发布时触发推送，临近开赛提醒由定时任务扫描。客户端另有 WorkManager 定期检查，按 15 分钟间隔调度，实际执行时间由系统决定。

## 1. 核对客户端

在极光控制台核对应用包名，当前客户端使用 `com.yoorme.squadsignup`。自建实例需要确保客户端的 AppKey 与服务端使用的极光应用一致。

- [AndroidManifest.xml](https://github.com/yoorme/df-squad-app/blob/main/app/src/main/AndroidManifest.xml) 声明 `JPUSH_APPKEY`。
- [PushManager.kt](https://github.com/yoorme/df-squad-app/blob/main/app/src/main/java/com/yoorme/squadsignup/notify/PushManager.kt) 初始化 SDK 并获取设备注册 ID。
- 登录后客户端通过 [设备接口](../src/app/api/me/devices/route.ts) 上报注册 ID。定期检查会尝试补报，退出登录时客户端尝试解绑。

## 2. 配置服务端

在对应实例的运行环境设置以下变量，并重启该实例。使用 Compose 时，请确认变量已传入应用容器。

| 变量 | 作用 |
| --- | --- |
| `JPUSH_APPKEY` | 与 Android 客户端匹配的应用标识 |
| `JPUSH_MASTER_SECRET` | 服务端调用极光接口的凭据，只放在服务端 |
| `CRON_SECRET` | 调度器调用提醒扫描接口时使用的独立密钥 |

[推送模块](../src/lib/push.ts) 在缺少极光凭据时跳过远程发送。不要把 Master Secret、调度密钥或真实设备 ID 放入源码、截图或公开日志。

## 3. 调度开赛提醒

配置定时任务每分钟向本站的 `GET /api/notifications/tick` 发送请求，在 `x-cron-secret` 请求头中传入 `CRON_SECRET`。已有定时器时先检查运行状态，避免重复配置。

[扫描任务](../src/app/api/notifications/tick/route.ts) 会处理过期赛事、检查已报名队员的提醒时间并记录去重信息。即使未配置极光凭据，扫描也可能写入记录。检查服务是否可用时请访问 `/login`。

## 4. 分段验证

1. 用测试设备登录隔离测试站点，在「我的 → 通知设置」开启对应通知，并允许系统通知。
2. 在极光控制台对该设备做单设备测试。若设备未收到，先检查应用标识、注册状态和系统通知权限。
3. 在测试站点发布公告，验证服务端发送与点击跳转。再用已报名的测试账号验证开赛提醒，检查定时器日志。
4. 分别验证前台、后台及进程退出后的表现。厂商通道需要在对应机型上单独确认。
