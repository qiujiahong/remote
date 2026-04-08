# 工作台路由恢复与菜单 URL 尾缀

## 1. 基本信息

- 任务 ID：`TASK-071`
- 状态：`已完成`
- 优先级：`P1`
- 创建时间：`2026-04-08 11:17:22`
- 更新时间：`2026-04-08 14:11:26`
- 完成时间：`2026-04-08 14:11:26`

## 2. 任务来源

- 关联需求：`REQ-WEB-011`, `REQ-WEB-013`, `REQ-WEB-033`, `REQ-WEB-041`, `REQ-N-01`
- 关联架构：
  - [web-terminal-and-realtime.md](../architecture/web-terminal-and-realtime.md)

## 3. 目标

- 刷新页面时先检查登录态；已登录则恢复到当前 URL 对应页面，未登录则回到登录页。
- 为工作台菜单和系统配置 tab 增加可刷新的 URL 尾缀。
- 修复可刷新 URL 尾缀下入口静态资源相对路径漂移，避免 `app.js`、`app.css`、`logo.svg` 与 `vendor/*` 请求落到子路由后缀中返回 `404`。
- 完成 dev 环境更新与验证。

## 4. 范围

### 包含

- 前端轻量路由状态
- 服务端 SPA 路由回落
- 入口 HTML 基础路径静态资源寻址修复
- 文档同步与 dev 验证

### 不包含

- 后端权限模型变更
- 工作台信息结构改版

## 5. 执行记录

- `2026-04-08 11:17:22` 创建任务并开始实现工作台 URL 路由恢复。
- `2026-04-08 14:11:26` 为工作台入口 HTML 注入与 `basePath` 一致的 `<base href>`，修复 `/remote/workspace/...` 与 `/remote/settings/...` 刷新后 `js/css/svg` 资源请求被拼到子路由导致 `404` 的问题；补充静态资源基路径回归测试，并完成文档同步与本地 HTTP 验证。

## 6. 交付物

- `src/server.js`
- `src/http-utils.js`
- `test/http-utils.test.js`
- `docs/requirements/web-terminal-and-realtime.md`
- `docs/architecture/web-terminal-and-realtime.md`

## 7. 完成说明

- 已完成：工作台、系统配置等 URL 尾缀刷新后，入口 HTML 会先声明正确的基础路径，`app.js`、`app.css`、`logo.svg` 和 `vendor/*` 不再落到子路由下返回 `404`。
- 已完成：补充静态资源基础路径回归测试，并通过本地 HTTP 请求验证 `/remote/workspace/terminal/demo` 返回的 HTML 已包含 `<base href="/remote/">`。
