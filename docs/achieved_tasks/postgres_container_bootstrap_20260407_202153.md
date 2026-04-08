# PostgreSQL 容器引导与项目环境变量收口

## 1. 基本信息

- 任务 ID：`TASK-062`
- 状态：`已完成`
- 优先级：`P1`
- 创建时间：`2026-04-07 20:21:53`
- 更新时间：`2026-04-07 20:28:18`
- 完成时间：`2026-04-07 20:28:18`

## 2. 任务来源

- 关联需求：`REQ-T-01`, `REQ-T-08`, `REQ-T-06`
- 关联架构：
  - [deployment-and-runtime.md](../architecture/deployment-and-runtime.md)
  - [storage-and-observability.md](../architecture/storage-and-observability.md)

## 3. 目标

- 为当前仓库补充项目级 `.env`、PostgreSQL Docker 启动脚本和 `docker-compose.yml` 备用文件。
- 在不重建既有 `postgres` 容器的前提下，检查并创建 `.env` 中声明的目标数据库。

## 4. 范围

### 包含

- 根目录 `.env`
- `docker-compose.yml`
- PostgreSQL 容器检查与启动脚本
- 项目环境变量优先级说明
- 部署与存储文档同步

### 不包含

- 将运行中主存储从 SQLite 切换为 PostgreSQL
- 编写数据库迁移逻辑

## 5. 交付物

- `.env`
- `docker-compose.yml`
- `scripts/ensure_postgres.sh`
- 文档更新

## 6. 验收标准

- 存在项目级 `.env` 且同名变量可覆盖当前 shell 环境
- `postgres` 容器存在时可直接复用，不存在时可按约定参数创建
- 脚本执行后，`.env` 中指定的数据库存在
- `docker-compose.yml` 与 `docker run` 参数保持一致

## 7. 依赖

- Docker
- 现有本机部署脚本

## 8. 执行记录

- `2026-04-07 20:21:53` 创建任务并开始实现
- `2026-04-07 20:24:37` 新增项目级 `.env`、`docker-compose.yml`、环境加载脚本和 PostgreSQL 幂等引导脚本
- `2026-04-07 20:27:12` 复用既有 `postgres` 容器并创建 `remote` 数据库
- `2026-04-07 20:28:07` 校验 `docker compose config` 可解析并确认目标库可用

## 9. 完成说明

- 已补充项目级 `.env`，并通过启动脚本与 macOS 服务脚本保证项目变量优先于全局同名变量。
- 已新增 `scripts/ensure_postgres.sh` 与 `docker-compose.yml`，其中幂等脚本会优先复用既有 `postgres` 容器。
- 当前本机已有的 `postgres` 容器镜像实际为 `postgres:15`；根据“容器已启动则直接使用”的约束，本次未重建容器，仅完成 `remote` 数据库创建与账号参数对齐。
