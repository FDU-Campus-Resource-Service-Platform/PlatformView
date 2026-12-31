# PlatformView 校园资源服务平台

本分支提供 M1 自习座位和 M2 整教室预约页面。登录后可按账号权限提交和撤销申请、处理初审及终审、查看站内通知和查询 M2 审计。配套后端见 [PlatformCloud 的 M2 联调说明](https://github.com/FDU-Campus-Resource-Service-Platform/PlatformCloud/blob/95e66abe353149d8d2a095a5dcd06f6ff5c5a644/platform-classroom-service/README.md)。

## 本地运行

使用 Node.js 22.12+ 或 24 和 pnpm 11。在本机的 `.env.local` 中将 `API_PROXY_TARGET` 设为单体后端或转发到该后端的网关地址，包含协议和端口，省略 `/api` 路径。执行以下命令，在 Vite 输出的本地地址打开页面。

```sh
pnpm install --frozen-lockfile
pnpm dev
```

生产构建使用同源 `/api`。静态文件位于 `dist/`，页面使用哈希路由。登录令牌只存放在当前标签页的 sessionStorage。页面通过身份、资源、座位、教室和支撑模块的公开接口访问业务数据。

## 自习座位

登录后打开「自习座位」或 `#/seat`，配套后端需要包含 V17 的 `platform-booking`。在启用的校区下按楼宇、楼层、房间、座位类型和设施查找空座。时间统一为北京时间。

- 「我的预约」支持在开始前取消未签到的预约，以及在签到窗口内签到。用 5 分钟后开始的预约可测试默认签到规则。通知入口需要 `support:notification:read`。
- 「违约记录」只展示超时未签到的记录。「再约一次」会带入原座位和明天的同一时段，可修改后提交，后端重新检查准入与占用。
- 「运营统计」要求 `support:audit:read`，可按天统计，也可输入座位 ID 和时间范围查询个人预约、整室申请和维修工单来源。

## 模块接入

- `src/api.ts` 处理登录、令牌、统一响应和会话失效。`src/main.ts` 注册路由，`src/App.vue` 管理导航。其他业务模块可与 `src/classroom/` 并列组织。
- M2 根据本人列表、两级待办、收件箱和审计查询的只读响应显示入口。业务操作由后端再次鉴权。三人联调需要申请人、初审人、终审人三个不同身份。
- 申请页只在有启用的限定教室时读取 `GET /api/identity/me/organizations`。按直接归属显示候选教室，读取失败时保留全校开放教室并提示重试。提交返回 8112 时更新教室列表，保留用途和时段。最终占用由后端复核，`SEAT_CONFLICT` 可表示教室不可用或已有时段冲突。 单体后端约定见 [教室联调说明](https://github.com/FDU-Campus-Resource-Service-Platform/PlatformCloud/blob/main/platform-classroom/README.md)。
- 开始和结束时间采用上海本地时间。终审通过进入待座位确认，待确认和撤销中的申请每 8 秒刷新一次。后端列表仅提供房间 ID，已加载的目录可显示教学楼和教室名，其他记录显示教室编号。

## 构建与测试

```sh
pnpm build
pnpm exec playwright install chromium
pnpm test
```

已安装 Chrome 时可用 `PLAYWRIGHT_CHANNEL=chrome pnpm test`。浏览器测试拦截 API 并使用独立样例，覆盖查座、签到、取消、历史复用、占用来源、权限、时间校验、跨日预约、撤销、初审驳回、终审通过、通知已读、审计筛选、会话过期和手机布局。
