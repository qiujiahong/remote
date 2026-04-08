# PostgreSQL 开发库命名与 dev 验证收口

## 1. 基本信息

- 任务 ID：`TASK-064`
- 状态：`已完成`
- 优先级：`P1`
- 创建时间：`2026-04-07 20:41:18`
- 更新时间：`2026-04-07 20:43:39`
- 完成时间：`2026-04-07 20:43:39`

## 2. 任务来源

- 关联需求：`REQ-T-01`, `REQ-T-08`, `REQ-T-06`
- 关联架构：
  - [deployment-and-runtime.md](../architecture/deployment-and-runtime.md)
  - [storage-and-observability.md](../architecture/storage-and-observability.md)

## 3. 目标

- 将仓库内原先使用 `uat` 标识的 PostgreSQL 辅助库统一切换为 `dev` 标识。
- 把实际开发库切换到 `remote_dev`，并重新拉起 dev 环境完成验证。

## 4. 范围

### 包含

- `.env` 与脚本中的 `POSTGRES_UAT_DB` 改为 `POSTGRES_DEV_DB`
- 实际数据库从 `remote_uat` 切换为 `remote_dev`
- README、需求、架构与任务文档同步
- 重新拉起 dev 环境验证

### 不包含

- 应用主存储从 SQLite 切换至 PostgreSQL
- 清理与本任务无关的历史业务库

## 5. 交付物

- `.env` 更新
- `scripts/ensure_postgres.sh`
- `scripts/init_postgres_databases.sh`
- 文档更新

## 6. 验收标准

- 仓库当前配置不再使用 `POSTGRES_UAT_DB`
- 开发库名称为 `remote_dev`
- `remote_dev` 从生产源库完成初始化
- dev 服务重新拉起并通过健康检查

## 7. 依赖

- Docker
- 现有 `postgres` 容器

## 8. 执行记录

- `2026-04-07 20:41:18` 创建任务并开始实现
- `2026-04-07 20:42:11` 将项目配置与脚本中的 `POSTGRES_UAT_DB` 统一切换为 `POSTGRES_DEV_DB`
- `2026-04-07 20:42:47` 从生产源库 `askdb` 重建 `remote` 与 `remote_dev`，并删除旧 `remote_uat`
- `2026-04-07 20:43:39` 重新拉起 dev 服务并验证 `/remote/healthz`、`/remote/readyz` 返回 `200`

## 9. 完成说明

- 当前仓库内当前态配置已不再使用 `POSTGRES_UAT_DB`，统一改为 `POSTGRES_DEV_DB`。
- PostgreSQL 开发库已切换为 `remote_dev`，并已从当前生产源库 `askdb` 完成初始化。
- dev 服务已重新拉起在 `http://127.0.0.1:13002/remote/`，当前保持运行。
