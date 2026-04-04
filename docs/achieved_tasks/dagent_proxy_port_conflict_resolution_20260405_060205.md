# dagent 代理端口冲突修复

## 1. 基本信息

- 任务 ID：`TASK-041`
- 状态：`已完成`
- 优先级：高
- 创建时间：`2026-04-05 06:02:05`
- 更新时间：`2026-04-05 06:02:05`
- 完成时间：`2026-04-05 06:02:05`

## 2. 任务来源

- 关联需求：
  - `REQ-WEB-033`
  - `REQ-WEB-038`
- 关联架构：
  - `WEB-025`
  - `WEB-030`

## 3. 目标

- 消除 `remote` PRD 与 `dagent` Web 在本机 `10002` 端口上的冲突。
- 确保 `http://127.0.0.1:10002/remote/` 始终返回当前 `remote` 项目。
- 让 `/dagent` 与 `/dagent-apis` 代理指向真实的 `dagent` Web / API 端口，而不是错误地回指 `remote` 自身。

## 4. 范围

### 包含

- `dagent` Web 本地监听端口调整
- `remote` 运行库中的 `/dagent`、`/dagent-apis` 代理端口修正
- 对应需求、架构和任务索引更新

### 不包含

- `dagent` API 业务改造
- 代理权限模型改造
- 非 `dagent` 代理项整理

## 5. 交付物

- 不再抢占 `10002` 的 `dagent` Web 开发服务
- 修正后的 `/dagent` 与 `/dagent-apis` 代理端口
- 同步后的需求、架构和任务文档

## 6. 验收标准

- `http://127.0.0.1:10002/remote/` 返回 `remote` 项目首页，而不是 `dagent` 的 Vite base 提示页。
- `dagent` Web 不再监听 `10002`，而是使用独立本地端口。
- `remote` 运行库中 `/dagent` 指向 `dagent` Web 的真实端口，`/dagent-apis` 指向 API 的真实端口。
- `/dagent`、`/dagent-apis` 代理未命中时，不会影响 `/remote/` 基础路径访问。

## 7. 依赖

- `/Users/jgdt/Desktop/codes/dagent/apps/web/vite.config.ts`
- `docs/requirements.md`
- `docs/requirements/web-terminal-and-realtime.md`
- `docs/architecture.md`
- `docs/architecture/web-terminal-and-realtime.md`
- `~/.remote-dev-assistant/runtime/app.sqlite`

## 8. 执行记录

- `2026-04-05 06:02:05` 创建任务，排查 `remote` 与 `dagent` 同占 `10002` 导致 `/remote/` 落到 `dagent` Vite 的问题。
- `2026-04-05 06:02:05` 确认 `dagent` Web 默认监听 `10002`，且 `remote` 运行库中的 `/dagent`、`/dagent-apis` 代理表错误地都指向 `10002`。
- `2026-04-05 06:02:05` 将 `dagent` Web 默认端口调整为 `10004` 并固定监听 `127.0.0.1`，随后重启 Web 开发服务。
- `2026-04-05 06:02:05` 更新 `remote` 运行库中的 `/dagent` -> `10004`、`/dagent-apis` -> `20002`，并回归验证 `/remote/`、`/dagent`、`/dagent-apis` 行为。

## 9. 完成说明

- 已完成：`remote` PRD 的 `10002` 端口不再与 `dagent` Web 冲突。
- 已完成：`/remote/` 已恢复为 `remote` 项目的稳定入口。
- 已完成：`dagent` 相关代理已改为命中前缀时才转发到真实的 `dagent` Web / API 端口。
