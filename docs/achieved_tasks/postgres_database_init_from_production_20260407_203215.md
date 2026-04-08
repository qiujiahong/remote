# PostgreSQL 生产库与测试库初始化收口

## 1. 基本信息

- 任务 ID：`TASK-063`
- 状态：`已完成`
- 优先级：`P1`
- 创建时间：`2026-04-07 20:32:15`
- 更新时间：`2026-04-07 20:34:29`
- 完成时间：`2026-04-07 20:34:29`

## 2. 任务来源

- 关联需求：`REQ-T-01`, `REQ-T-08`, `REQ-T-06`
- 关联架构：
  - [deployment-and-runtime.md](../architecture/deployment-and-runtime.md)
  - [storage-and-observability.md](../architecture/storage-and-observability.md)

## 3. 目标

- 明确 PostgreSQL 生产库使用 `remote`，开发库使用 `remote_dev`。
- 提供从当前生产源库初始化两套库的显式脚本，并完成本机实际初始化。

## 4. 范围

### 包含

- `.env` 补充生产库、测试库与源库配置
- PostgreSQL 初始化脚本
- 部署与存储文档同步
- 本机 `remote` / `remote_dev` 初始化验证

### 不包含

- 应用主存储切换到 PostgreSQL
- 跨环境自动化迁移流程

## 5. 交付物

- `scripts/init_postgres_databases.sh`
- `.env` 更新
- 文档更新

## 6. 验收标准

- `POSTGRES_DB=remote`
- `POSTGRES_DEV_DB=remote_dev`
- 能通过脚本从当前生产源库初始化两套数据库
- 初始化后两套数据库可正常连接

## 7. 依赖

- Docker
- 已存在的 `postgres` 容器或可创建容器的 Docker 环境

## 8. 执行记录

- `2026-04-07 20:32:15` 创建任务并开始实现
- `2026-04-07 20:33:04` 补充 `POSTGRES_DEV_DB`、`POSTGRES_SOURCE_DB` 配置并新增显式初始化脚本
- `2026-04-07 20:33:42` 从当前生产源库 `askdb` 重建并恢复 `remote` 与 `remote_dev`
- `2026-04-07 20:34:29` 验证 `remote`、`remote_dev` 连接可用并完成测试回归

## 9. 完成说明

- 生产库固定为 `remote`，开发库固定为 `remote_dev`。
- 当前初始化源库固定为 `askdb`，来自现有生产环境 PostgreSQL 容器中的业务数据库。
- `npm run db:postgres:ensure` 只负责容器与数据库存在性检查；`npm run db:postgres:init` 才会执行重建并从源库恢复数据。
