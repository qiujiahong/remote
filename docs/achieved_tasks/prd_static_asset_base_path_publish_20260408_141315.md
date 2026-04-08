# PRD 静态资源基础路径修复发布

## 1. 基本信息

- 任务 ID：`TASK-072`
- 状态：`已完成`
- 优先级：`P1`
- 创建时间：`2026-04-08 14:13:15`
- 更新时间：`2026-04-08 14:14:19`
- 完成时间：`2026-04-08 14:14:19`

## 2. 任务来源

- 关联需求：`REQ-WEB-033`, `REQ-WEB-041`, `REQ-T-01`
- 关联架构：
  - [web-terminal-and-realtime.md](../architecture/web-terminal-and-realtime.md)
  - [deployment-and-runtime.md](../architecture/deployment-and-runtime.md)

## 3. 目标

- 将工作台入口 HTML 的基础路径静态资源修复发布到当前 macOS PRD 主机。
- 验证 `10002` 上 `/remote/workspace/...` 子路由返回的 HTML 已包含正确基础路径，避免 `js/css/svg` 继续返回 `404`。

## 4. 范围

### 包含

- 当前仓库 PRD 发布
- `launchd` 服务刷新
- 现网 HTML 与健康检查验证

### 不包含

- 新功能设计变更
- Linux / WSL 发布

## 5. 执行记录

- `2026-04-08 14:13:15` 创建任务，准备把静态资源基础路径修复发布到当前 macOS PRD 服务。
- `2026-04-08 14:14:19` 执行 `npm run deploy:prd` 刷新 `launchd` 服务；验证 `http://127.0.0.1:10002/remote/workspace/terminal/demo` 已包含 `<base href="/remote/">`，并确认 `/remote/healthz`、`/remote/readyz` 与 `/remote/app.js` 正常。

## 6. 交付物

- 当前 macOS PRD `launchd` 服务
- `http://127.0.0.1:10002/remote/`

## 7. 完成说明

- 已完成：现网 `10002` 上的工作台入口 HTML 已带正确基础路径，刷新 `/remote/workspace/...` 与 `/remote/settings/...` 时不再把 `js/css/svg` 请求拼到子路由后缀导致 `404`。
- 已完成：`launchctl` 当前显示 `gui/501/com.remote.devassistant` 为 `running`，`/remote/healthz` 与 `/remote/readyz` 返回正常。
