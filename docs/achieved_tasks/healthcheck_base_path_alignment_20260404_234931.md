# 健康检查基础路径对齐

## 1. 基本信息

- 任务 ID：`TASK-039`
- 状态：`已完成`
- 优先级：中
- 创建时间：`2026-04-04 23:49:31`
- 更新时间：`2026-04-04 23:49:31`
- 完成时间：`2026-04-04 23:49:31`

## 2. 任务来源

- 关联需求：
  - `REQ-WEB-033`
- 关联架构：
  - `WEB-025`
  - `OPS-002`

## 3. 目标

- 让健康检查接口和其他页面、API、WebSocket 一样，统一跟随工作台基础路径。
- 默认部署在 `/remote/` 时，把健康检查地址收口为 `/remote/healthz` 与 `/remote/readyz`。
- 更新部署与架构文档，避免验证命令继续使用根路径。

## 4. 范围

### 包含

- 服务端健康检查路由匹配逻辑调整
- 基础路径路由匹配工具与单元测试
- 部署、需求与架构文档同步

### 不包含

- 健康检查响应结构调整
- 认证策略重构
- 代理路径模型调整

## 5. 交付物

- 跟随基础路径的健康检查接口
- 对应单元测试
- 同步后的部署、需求与架构文档

## 6. 验收标准

- `basePath=/remote` 时，`GET /remote/healthz` 和 `GET /remote/readyz` 返回正常。
- `basePath=/remote` 时，根路径 `/healthz` 和 `/readyz` 不再作为正式健康检查入口。
- 基础路径为空时，健康检查仍可继续工作在根路径。
- 部署文档中的验证命令已切换为 `/remote/healthz` 和 `/remote/readyz`。

## 7. 依赖

- `src/server.js`
- `src/http-utils.js`
- `test/http-utils.test.js`
- `docs/deployment-macos.md`
- `docs/requirements.md`
- `docs/requirements/web-terminal-and-realtime.md`
- `docs/architecture.md`
- `docs/architecture/web-terminal-and-realtime.md`
- `docs/architecture/storage-and-observability.md`
- `docs/architecture/auth-and-access.md`

## 8. 执行记录

- `2026-04-04 23:49:31` 创建任务，开始把健康检查接口收口到工作台基础路径下。
- `2026-04-04 23:49:31` 把健康检查路由改为基于基础路径归一化结果匹配，默认部署下切换为 `/remote/healthz` 与 `/remote/readyz`。
- `2026-04-04 23:49:31` 补充基础路径路由匹配工具与单元测试，覆盖带 `/remote` 和空基础路径两种情况。
- `2026-04-04 23:49:31` 同步更新部署、需求与架构文档，并执行语法检查、单元测试和本地健康检查验证。

## 9. 完成说明

- 已完成：健康检查入口已统一纳入基础路径策略，默认部署下使用 `/remote/healthz` 和 `/remote/readyz`。
- 已完成：新增单元测试覆盖基础路径与根路径两种匹配行为。
- 已完成：部署和架构文档中的健康检查地址已同步改为基础路径版本。
