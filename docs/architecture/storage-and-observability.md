# 存储、审计与可观测性架构

来源总需求：

- [REQ-F-08](../architecture.md)
- [REQ-T-06](../architecture.md)
- [REQ-T-10](../architecture.md)

## 1. 子需求台账

| ID | 需求 | 状态 | 说明 |
| --- | --- | --- | --- |
| `AUD-001` | 记录登录、登出、创建会话、关闭会话等关键事件 | 已设计（MVP） | 写入审计日志表，并通过系统配置中的审计日志页查询 |
| `AUD-002` | 记录服务异常和终端连接异常 | 已设计（MVP） | 结构化错误日志 |
| `AUD-003` | 记录用户操作审计日志 | 已设计（后续） | MVP 只记录关键事件，不录全量命令内容 |
| `AUD-004` | 提供基础诊断页面 | 已设计（后续） | 先以诊断接口和日志代替 |
| `DATA-001` | 保存终端会话元数据 | 已设计（MVP） | 会话 ID、状态、目录、名称等 |
| `DATA-002` | 浏览器断开后服务端仍保留会话记录 | 已设计（MVP） | DB 元数据不随连接删除 |
| `DATA-003` | 初期单机存储采用 SQLite | 已设计（MVP） | 单文件部署简单 |
| `DATA-004` | 后续可升级到 PostgreSQL | 已设计（后续） | 仓储层抽象预留 |
| `OPS-001` | 服务端需要结构化日志 | 已设计（MVP） | JSON log |
| `OPS-002` | 暴露基础健康检查接口 | 已设计（MVP） | 健康检查接口跟随服务基础路径；默认部署下为 `/remote/healthz` 和 `/remote/readyz` |
| `OPS-003` | 记录关键错误、认证异常、连接异常、进程退出事件 | 已设计（MVP） | 统一事件模型 |
| `OPS-004` | 提供最小化管理面板或诊断命令 | 已设计（后续） | MVP 使用 CLI/接口 |

## 2. 存储策略

MVP 使用 SQLite，原因如下：

1. 部署简单，适合单机工具形态。
2. 不需要单独安装数据库服务。
3. 足以支持用户、登录态、会话元数据和审计日志。

不推荐在 MVP 把终端原始输出全文持久化到数据库中。

原因：

- 输出数据量大
- 敏感信息风险高
- 查询价值低于存储成本
- `tmux` 已能提供基本 scrollback

## 3. 建议数据表

### 3.1 `users`

- `id`
- `username`
- `password_hash`
- `role`
- `created_at`
- `updated_at`

### 3.2 `auth_sessions`

- `id`
- `user_id`
- `token_hash`
- `created_at`
- `last_seen_at`
- `expires_at`
- `revoked_at`

### 3.3 `terminal_sessions`

- `id`
- `owner_user_id`
- `display_name`
- `status`
- `cwd`
- `shell`
- `platform`
- `tmux_session_name`
- `created_at`
- `last_attached_at`
- `closed_at`
- `exit_reason`

### 3.4 `terminal_connections`

- `id`
- `terminal_session_id`
- `user_id`
- `connected_at`
- `disconnected_at`
- `disconnect_reason`

### 3.5 `attach_tokens`

- `id`
- `terminal_session_id`
- `user_id`
- `token_hash`
- `expires_at`
- `used_at`

### 3.6 `audit_logs`

- `id`
- `user_id`
- `event_type`
- `target_type`
- `target_id`
- `result`
- `ip_address`
- `user_agent`
- `metadata_json`
- `created_at`

## 4. 日志模型

### 4.1 日志分类

- 应用日志
- 认证日志
- 会话生命周期日志
- WebSocket 连接日志
- 异常日志

### 4.2 日志字段建议

- `timestamp`
- `level`
- `event`
- `request_id`
- `user_id`
- `session_id`
- `connection_id`
- `message`
- `metadata`

## 5. 健康检查

### 5.1 `/remote/healthz`

返回服务进程是否存活。

### 5.2 `/remote/readyz`

返回以下依赖是否正常：

- SQLite 可读写
- `tmux` 命令可执行
- 会话管理器初始化完成

## 6. 审计事件建议

至少记录以下事件：

- `auth.login.success`
- `auth.login.failed`
- `auth.logout`
- `terminal.session.created`
- `terminal.session.attached`
- `terminal.session.detached`
- `terminal.session.closed`
- `terminal.session.exited`
- `terminal.session.attach_failed`
- `system.reconcile.completed`

审计查询入口：

- `GET /api/admin/audit-logs`
- 工作台全屏系统配置中的“审计日志”页面

## 7. 数据保留策略

- `auth_sessions` 过期会话定期清理
- `attach_tokens` 短期保留后清理
- `terminal_connections` 可按时间清理
- `audit_logs` 保留周期可配置

## 8. 升级路径

后续若从单用户单机扩展到多用户或远程部署，可按以下方向演进：

1. SQLite 抽象为 Repository 层。
2. 切换至 PostgreSQL。
3. 将结构化日志接入外部日志系统。
4. 增加只读诊断页面或管理页面。

当前仓库可通过本地 Docker 容器预先准备 PostgreSQL 实例，用于验证连接参数、数据库创建流程和未来迁移脚本，但不替代 MVP 的 SQLite 主存储路径。

若启用该辅助 PostgreSQL 实例，建议固定维护两套库：

- `remote`：生产用途
- `remote_dev`：开发用途

初始化策略：

- 生产与开发环境分别通过 `.env.prd` 与 `.env.dev` 选择当前使用的单个 `POSTGRES_DB`
- 首次建库或需要重置验证环境时，通过显式脚本从当前生产源库导出并恢复到当前环境配置中的 `POSTGRES_DB`
- 日常容器保活与数据库存在性检查，不自动覆盖已有数据

SQLite 迁移策略：

- 发布 PRD 前，可通过显式脚本把当前 SQLite 运行库中的应用表迁移到 PostgreSQL
- 迁移结果写入 `POSTGRES_DB` 下的独立 `POSTGRES_SCHEMA`，默认是 `rda`
- 迁移脚本只管理应用自身表，不覆盖目标库 `public` 中已有业务对象
- 当前服务运行态仍继续读写 SQLite；PostgreSQL 迁移用于数据备份、校验和后续切换准备

系统配置页展示策略：

- 在“系统配置”页面中仅展示当前环境对应的 PostgreSQL 连接摘要
- 所有数据库字段均为只读展示，不参与系统配置保存接口
- 密码类字段仅返回脱敏后的星号值，不向浏览器暴露明文
