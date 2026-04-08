# SQLite 到 PostgreSQL 迁移与 PRD 发布

## 1. 基本信息

- 任务 ID：`TASK-072`
- 状态：`已归档`
- 优先级：`P0`
- 创建时间：`2026-04-08 11:28:59`
- 更新时间：`2026-04-08 11:33:32`
- 完成时间：`2026-04-08 11:33:32`

## 2. 任务来源

- 关联需求：`REQ-T-01`, `REQ-T-06`, `REQ-T-10`, `REQ-DEP-001`, `REQ-OBS-006`, `REQ-OBS-008`
- 关联架构：
  - [deployment-and-runtime.md](../architecture/deployment-and-runtime.md)
  - [storage-and-observability.md](../architecture/storage-and-observability.md)

## 3. 目标

- 在发布生产环境前，将当前 PRD SQLite 运行库中的核心业务数据迁移到 PostgreSQL。
- 避免与 PostgreSQL 现有 `public` schema 中的历史数据冲突，将应用迁移数据隔离到独立 schema。
- 完成当前 mac 主机的 PRD 重新部署，并验证 `launchd`、端口 `10002`、健康检查和生产入口可用。

## 4. 范围

### 包含

- 生产 SQLite 数据盘点与源路径确认
- PostgreSQL 目标库与 schema 规划
- SQLite -> PostgreSQL 迁移脚本实现与校验
- PRD 部署脚本复用与发布后验证
- 需求、架构、部署文档同步

### 不包含

- 将运行时主存储从 SQLite 切换为 PostgreSQL
- PostgreSQL 驱动下的 Repository 层改造
- Linux / WSL 实机发布验证

## 5. 交付物

- SQLite -> PostgreSQL 迁移脚本
- 生产迁移执行记录与校验结果
- 更新后的发布与存储文档
- 刷新后的 PRD `launchd` 服务

## 6. 验收标准

- 生产 SQLite 关键表可完整迁移到 PostgreSQL 指定 schema
- SQLite 与 PostgreSQL 的目标表行数校验一致
- `npm run deploy:prd` 成功完成并刷新当前 mac 主机 PRD
- `http://127.0.0.1:10002/remote/`、`/remote/healthz`、`/remote/readyz` 验证通过

## 7. 依赖

- 当前 mac 主机的 `launchd`、Node.js、`tmux`
- 本地 Docker `postgres` 容器
- 现有 PRD SQLite 运行库 `~/.remote-dev-assistant/runtime/app.sqlite`

## 8. 执行记录

- `2026-04-08 11:28:59` 创建任务，开始梳理 SQLite 到 PostgreSQL 的生产迁移与 PRD 发布链路。
- `2026-04-08 11:31:00` 确认当前 PRD SQLite 源库位于 `~/.remote-dev-assistant/runtime/app.sqlite`，包含 11 张应用表；其中 `audit_logs` 当前为 `2023` 行。
- `2026-04-08 11:31:00` 校验本地 `postgres` 容器与 `remote` 生产库可用，发现目标库 `public` schema 已存在历史表，因此迁移改为写入独立 `rda` schema。
- `2026-04-08 11:33:20` 完成 `scripts/migrate_sqlite_to_postgres.js` 语法校验，并按 `.env.prd` 执行 `npm run db:postgres:migrate:sqlite`。
- `2026-04-08 11:33:20` 迁移完成并核对 `rda` schema 中 `users`、`roles`、`auth_sessions`、`terminal_sessions`、`attach_tokens`、`terminal_access_grants`、`terminal_role_access_grants`、`terminal_service_proxies`、`system_service_proxies`、`audit_logs`、`system_settings` 共 11 张表的行数与 SQLite 完全一致。
- `2026-04-08 11:33:25` 执行 `npm test` 与 `RDA_ENV_NAME=prd npm run doctor`，测试 `64/64` 通过，生产运行依赖检查正常。
- `2026-04-08 11:33:32` 执行 `npm run deploy:prd`，刷新当前 mac 主机的 `launchd` PRD 服务。
- `2026-04-08 11:33:32` 验证 `http://127.0.0.1:10002/remote/` 返回 `200`，`/remote/healthz` 返回 `{"ok":true}`，`/remote/readyz` 返回 `{"ok":true,"checks":{"database":true,"tmux":true}}`，当前监听 PID 为 `41795`。

## 9. 完成说明

- 已完成：生产 SQLite 数据已成功迁移到 PostgreSQL `remote.rda` schema，11 张应用表行数与 SQLite 一致。
- 已完成：当前 mac 主机 PRD 已重新发布到 `launchd`，并恢复监听 `127.0.0.1:10002`。
- 已完成：README、部署文档、需求文档与架构文档已同步补充迁移命令、独立 schema 约束和发布前置步骤。
