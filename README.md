# PlatformView 校园资源服务平台

本分支提供 M2 整教室预约和 M3 物业报修页面。登录后按账号权限显示预约、审批、报修、通知和审计入口。联合验收使用同时包含 [M2 教室审批与准入](https://github.com/FDU-Campus-Resource-Service-Platform/PlatformCloud/blob/main/platform-classroom/README.md) 和 [M3 维修工单](https://github.com/FDU-Campus-Resource-Service-Platform/PlatformCloud/pull/15) 的单体后端。报修流程见 [M3 报修验收](https://github.com/FDU-Campus-Resource-Service-Platform/PlatformCloud/blob/64cf7dc6b3400bac66b4a34d3e900f744c181749/platform-maintenance/README.md)。

## 本地运行

使用 Node.js 22.12+ 或 24 和 pnpm 11。在本机的 `.env.local` 中将 `API_PROXY_TARGET` 设为单体后端或转发到该后端的网关地址，包含协议和端口，省略 `/api` 路径。执行以下命令，在 Vite 输出的本地地址打开页面。

```sh
pnpm install --frozen-lockfile
pnpm dev
```

生产构建使用同源 `/api`。静态文件位于 `dist/`，页面使用哈希路由。登录令牌只存放在当前标签页的 sessionStorage。前端使用同一后端提供的身份、资源、教室、维修、通知与审计接口。教室和维修模块分别通过 Booking 的公开接口写入整室占用和维修限制。

## 模块接入

- `src/api.ts` 处理登录、令牌、统一响应和会话失效。`src/main.ts` 注册路由，`src/App.vue` 管理导航。其他业务模块可与 `src/classroom/` 并列组织。
- M2 根据本人列表、两级待办、收件箱和审计查询的只读响应显示入口。业务操作由后端再次鉴权。三人联调需要申请人、初审人、终审人三个不同身份。
- 申请页只在有启用的限定教室时读取 `GET /api/identity/me/organizations`。按直接归属显示候选教室，读取失败时保留全校开放教室并提示重试。提交返回 8112 时更新教室列表，保留用途和时段。最终占用由后端复核，`SEAT_CONFLICT` 可表示教室不可用或已有时段冲突。
- 开始和结束时间采用上海本地时间。终审通过进入待座位确认，待确认和撤销中的申请每 8 秒刷新一次。后端列表仅提供房间 ID，已加载的目录可显示教学楼和教室名，其他记录显示教室编号。
- `src/shared/` 中的房间选择器、房间名称缓存和分页列表由 M2、M3 共用。只有预约页向 `RoomPicker` 传入院系筛选函数。报修页可以选择其他院系的启用教室，两端均排除停用教室。

## M3 报修联调

登录后从“物业报修”或 `#/maintenance` 打开。页面通过 `GET /api/maintenance/tickets/access` 获取当前账号的能力。已有教室入口不依赖报修权限查询成功。联调时请确认后端包含 V16 工单迁移，管理员已授予相应岗位权限。

| 账号权限 | 页面及操作 |
| --- | --- |
| `maintenance:report` | “我的报修”可选房间和座位、上报故障、查看进度与流转记录，验收关闭后可评价一次 |
| `maintenance:report` 与 `maintenance:accept` | 原报修人可验收通过或退回返修 |
| `maintenance:dispatch` | “待派单”和“可改派”对应 `GET /api/maintenance/tickets/dispatch` 及其 `assigned=true` 查询。候选人来自 `GET /api/identity/maintenance-technicians` |
| `maintenance:operate` | “维修任务”仅显示自己的未关闭工单，可开始维修和提交完工 |
| `support:audit:read` | 在“操作审计”选择“物业报修”，按工单编号查询操作人、状态、房间和升级次数 |
| `support:notification:read` | 在“站内通知”查看派单、超时、完工或验收提醒 |

使用三个独立账号验收同一工单。报修人提交后，调度员从列表选人，维修人员开始维修并提交完工。报修人先退回，维修人员再次完工，再验收通过并评分。各角色用“刷新”查看其他人的操作结果。

改派时，页面会向 `POST /api/maintenance/tickets/{id}/assignment` 同时提交 `technicianUserId` 和 `previousTechnicianUserId`。若另一人已经改派或目标人员失去权限，页面提示并刷新，避免覆盖已有派单。调度页面仅使用工单摘要，不主动读取参与人详情。维修期间暂停整间房的座位预约，完工待验收和返修时仍保持限制，验收通过时只解除本工单的限制。遇到临时锁冲突时由后台重试，其他有效工单、教室占用或个人预约仍会限制座位。

## 构建与测试

```sh
pnpm build
pnpm exec playwright install chromium
pnpm test
```

已安装 Chrome 时可用 `PLAYWRIGHT_CHANNEL=chrome pnpm test`。浏览器测试拦截 API 并使用独立样例，覆盖权限、时间校验、跨日预约、撤销、初审驳回、终审通过、通知已读、审计筛选、会话过期和手机布局。

`tests/maintenance.spec.ts` 使用模拟接口检查报修表单、派单与过期改派、维修完工、验收退回和一次性评价。`tests/classroom.spec.ts` 同时覆盖 M2 与 M3 审计筛选、查询失败和切换时清空旧记录。浏览器直连单体后端时，还须核对座位搜索与直接预约的结果。
