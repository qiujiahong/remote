# 远程开发助手系统架构设计

## 1. 文档说明

- 文档目标：基于 [requirements.md](./requirements.md) 输出系统架构设计
- 当前版本：`v0.3`
- 设计范围：单机部署、浏览器访问、登录鉴权、多终端会话、断线重连、macOS/Linux/WSL 支持
- 推荐实现基线：`Web 前端 + API 服务 + WebSocket 网关 + 会话管理器 + tmux 会话后端 + SQLite`
- 任务跟踪：活动任务位于 `docs/tasks/`，已归档任务位于 `docs/achieved_tasks/`

## 2. 状态定义

为满足“每个需求都要有 ID 号和完成状态”，本架构文档统一使用以下状态：

- `已设计（MVP）`：已完成架构设计，纳入第一版实现
- `已设计（后续）`：已完成架构设计，但不纳入第一版实现
- `暂缓`：需求已识别，但当前版本不展开设计实现细节

## 3. 架构目标

系统需要优先满足以下目标：

1. 浏览器关闭、刷新或短时断线时，终端会话继续运行。
2. 同一用户可以并行管理多个终端会话。
3. 所有终端能力都必须受登录鉴权保护。
4. 在 macOS、Linux 和 WSL 中保持一致的使用方式。
5. 先做单机单实例闭环，再为多用户和扩展能力预留接口。

## 4. 需求总表

下表是从需求文档抽取后的一级需求台账。详细子需求见后续子模块文档。

| ID | 需求名称 | 来源 | 状态 | 对应文档 |
| --- | --- | --- | --- | --- |
| `REQ-F-01` | 用户认证与访问控制 | 3.1 | 已设计（MVP） | [auth-and-access.md](./architecture/auth-and-access.md) |
| `REQ-F-02` | 终端会话管理 | 3.2 | 已设计（MVP） | [terminal-session-manager.md](./architecture/terminal-session-manager.md) |
| `REQ-F-03` | 多终端并发 | 3.3 | 已设计（MVP） | [web-terminal-and-realtime.md](./architecture/web-terminal-and-realtime.md) |
| `REQ-F-04` | 浏览器终端交互 | 3.4 | 已设计（MVP） | [web-terminal-and-realtime.md](./architecture/web-terminal-and-realtime.md) |
| `REQ-F-05` | 断线重连与状态恢复 | 3.5 | 已设计（MVP） | [web-terminal-and-realtime.md](./architecture/web-terminal-and-realtime.md) |
| `REQ-F-06` | 终端生命周期控制 | 3.6 | 已设计（MVP） | [terminal-session-manager.md](./architecture/terminal-session-manager.md) |
| `REQ-F-07` | 环境与执行上下文 | 3.7 | 已设计（MVP） | [terminal-session-manager.md](./architecture/terminal-session-manager.md) |
| `REQ-F-08` | 审计与日志 | 3.8 | 已设计（MVP） | [storage-and-observability.md](./architecture/storage-and-observability.md) |
| `REQ-T-01` | 部署形态 | 4.1 | 已设计（MVP） | [deployment-and-runtime.md](./architecture/deployment-and-runtime.md) |
| `REQ-T-02` | 总体架构 | 4.2 | 已设计（MVP） | [architecture.md](./architecture.md) |
| `REQ-T-03` | 终端实现要求 | 4.3 | 已设计（MVP） | [terminal-session-manager.md](./architecture/terminal-session-manager.md) |
| `REQ-T-04` | 通信协议 | 4.4 | 已设计（MVP） | [web-terminal-and-realtime.md](./architecture/web-terminal-and-realtime.md) |
| `REQ-T-05` | 认证与安全 | 4.5 | 已设计（MVP） | [auth-and-access.md](./architecture/auth-and-access.md) |
| `REQ-T-06` | 会话状态持久化 | 4.6 | 已设计（MVP） | [storage-and-observability.md](./architecture/storage-and-observability.md) |
| `REQ-T-07` | 进程与资源管理 | 4.7 | 已设计（MVP） | [terminal-session-manager.md](./architecture/terminal-session-manager.md) |
| `REQ-T-08` | 跨平台兼容性 | 4.8 | 已设计（MVP） | [deployment-and-runtime.md](./architecture/deployment-and-runtime.md) |
| `REQ-T-09` | 前端技术要求 | 4.9 | 已设计（MVP） | [web-terminal-and-realtime.md](./architecture/web-terminal-and-realtime.md) |
| `REQ-T-10` | 可观测性与运维 | 4.10 | 已设计（MVP） | [storage-and-observability.md](./architecture/storage-and-observability.md) |
| `REQ-N-01` | 可用性 | 5.1 | 已设计（MVP） | [web-terminal-and-realtime.md](./architecture/web-terminal-and-realtime.md) |
| `REQ-N-02` | 稳定性 | 5.2 | 已设计（MVP） | [terminal-session-manager.md](./architecture/terminal-session-manager.md) |
| `REQ-N-03` | 安全性 | 5.3 | 已设计（MVP） | [auth-and-access.md](./architecture/auth-and-access.md) |
| `REQ-N-04` | 可扩展性 | 5.4 | 已设计（MVP） | [deployment-and-runtime.md](./architecture/deployment-and-runtime.md) |
| `REQ-S-01` | 当前阶段优先实现范围 | 6.1 | 已设计（MVP） | [architecture.md](./architecture.md) |
| `REQ-S-02` | 当前阶段暂缓范围 | 6.2 | 暂缓 | [architecture.md](./architecture.md) |

## 5. 总体架构

### 5.1 组件图

```text
+--------------------------- Browser ---------------------------+
| Login Page | Session Sidebar | Terminal Tabs | xterm.js UI   |
+-------------------------+--------------------+---------------+
                          | HTTPS / WebSocket
                          v
+--------------------- Remote Dev Assistant --------------------+
|  API Router  |  Auth Service  |  Attach Token Service        |
|  Session API |  WebSocket Gateway | Audit Logger             |
|---------------------------------------------------------------|
|  Terminal Session Manager                                     |
|  - session registry                                           |
|  - lifecycle control                                          |
|  - bridge PTY manager                                         |
|---------------------------------------------------------------|
|  Tmux Adapter                                                 |
|  - create session                                             |
|  - attach bridge                                              |
|  - kill session                                               |
|  - state reconcile                                            |
+------------------------+------------------+-------------------+
                         |                  |
                         v                  v
                 +---------------+   +------------------+
                 | tmux server   |   | SQLite database  |
                 | shell session |   | users/sessions   |
                 | detached run  |   | logs/metadata    |
                 +---------------+   +------------------+
```

### 5.2 核心设计原则

1. 终端生命周期与浏览器连接解耦。
2. 控制面和数据面分离。
控制面指登录、会话创建、会话列表、关闭会话等 HTTP API。
数据面指终端输入输出、resize、状态推送等 WebSocket 流。
3. 单机优先，但模块边界明确。
4. 默认不持久化终端原始输出内容，只保存元数据和审计事件。
5. 通过 `tmux` 作为会话后端，优先解决断线保活和重连恢复问题。

## 6. 核心组件设计

### 6.1 Web 前端

- 提供登录页、终端工作台、会话列表、多终端标签页。
- 使用终端模拟组件渲染 shell 交互界面。
- 通过 HTTP API 管理会话，通过 WebSocket 连接终端流。

### 6.2 API 与鉴权层

- 负责登录、登出、会话校验、Attach Token 生成。
- 保护所有受限页面、HTTP API 和终端连接入口。
- 在 MVP 中采用服务端 Session + 安全 Cookie。

### 6.3 WebSocket 终端网关

- 建立浏览器与终端桥接 PTY 的双向流。
- 接收输入、resize、心跳、断线重连等消息。
- 将终端输出和状态事件推送到前端。

### 6.4 Terminal Session Manager

- 负责创建、关闭、查询、恢复终端会话。
- 维护会话状态机和桥接连接状态。
- 负责用户会话与底层 `tmux` 会话的映射。

### 6.5 Tmux Adapter

- 底层真实 shell 不直接绑定到 WebSocket。
- 每个“终端会话”对应一个独立的 `tmux session`。
- 浏览器连接时，服务端启动一个短生命周期桥接 PTY，执行 `tmux attach-session -t <session>`。
- 浏览器断开时，只关闭桥接 PTY，不关闭 `tmux session`。

这是本架构的核心决策，因为它天然支持：

- 网页关闭后终端仍运行
- 页面刷新后重新附着
- 同一终端会话的多次连接
- 服务重启后的会话重新发现与恢复

### 6.6 存储与日志层

- 使用 SQLite 保存用户、登录态、终端元数据、审计事件。
- 不将终端输出全文写入数据库，避免性能和隐私问题。
- 终端历史滚动内容由 `tmux` 的 pane history 保存。

## 7. 关键设计决策

### 7.1 终端后端选择

推荐默认实现为 `tmux backend`，而不是“单纯把 PTY 进程保存在应用内存中”。

原因：

1. 浏览器断开不影响终端运行。
2. 终端会话天然支持 detach / attach。
3. Web 服务重启后仍有机会恢复既有会话。
4. macOS、Linux、WSL 均可统一工作。

### 7.2 鉴权模型

- 浏览器先通过账号密码登录。
- 服务端签发 Session Cookie。
- 前端在创建终端连接前，先通过受保护 HTTP API 获取一次性 `attach token`。
- WebSocket 握手同时校验 Cookie 和 `attach token`。

这样可以避免“仅凭 Cookie 直接连终端流”带来的权限边界不清问题。

### 7.3 数据持久化策略

- SQLite 用于元数据和审计日志。
- `tmux` 用于终端会话的运行态持久化。
- 两者组合起来，共同覆盖“会话元数据”和“真实终端状态”。

### 7.4 跨平台策略

- macOS 与 Linux 直接运行本地服务。
- WSL 在 Linux 子系统内运行服务。
- 浏览器可以是本机浏览器，也可以通过端口转发访问。
- 路径处理、默认 shell、守护方式按 OS 适配。

## 8. 核心流程

### 8.1 登录流程

1. 用户访问受保护页面，被重定向到登录页。
2. 用户提交账号密码。
3. Auth Service 验证凭证并创建 Session。
4. 浏览器获得 Session Cookie，进入工作台。

### 8.2 创建终端流程

1. 前端调用 `POST /api/sessions`。
2. Session Manager 生成会话 ID 与元数据。
3. Tmux Adapter 创建新的 `tmux session`，设置默认目录、shell、环境变量。
4. 数据库写入会话记录，状态切换为 `RUNNING`。
5. 前端申请 `attach token` 并建立 WebSocket。

### 8.3 终端连接流程

1. 前端用 `attach token` 建立 WebSocket。
2. Gateway 校验登录态和目标会话权限。
3. Bridge PTY 启动 `tmux attach-session`。
4. 浏览器输入输出与 Bridge PTY 双向转发。
5. 断线时仅销毁 Bridge PTY。

### 8.4 页面刷新或重连流程

1. 前端重新加载工作台。
2. 通过 `GET /api/sessions` 取回当前会话列表。
3. 用户选择已有会话，重新申请 `attach token`。
4. Gateway 重新创建 Bridge PTY 并附着到现有 `tmux session`。

### 8.5 手动关闭终端流程

1. 用户发起关闭会话。
2. Session Manager 先标记会话为 `CLOSING`。
3. 关闭所有活动 Bridge PTY。
4. Tmux Adapter 执行 `tmux kill-session`。
5. 数据库状态更新为 `EXITED`。

## 9. 会话状态模型

会话建议使用以下状态：

- `CREATING`
- `RUNNING`
- `DETACHED`
- `ATTACHING`
- `CLOSING`
- `EXITED`
- `ERROR`

说明：

- `RUNNING`：终端存在，且至少有一个桥接连接或可被附着
- `DETACHED`：终端仍在运行，但当前无浏览器连接
- `EXITED`：shell 或手动关闭导致会话结束
- `ERROR`：创建、附着或恢复过程中出现异常

## 10. 子模块文档

- [auth-and-access.md](./architecture/auth-and-access.md)
- [web-terminal-and-realtime.md](./architecture/web-terminal-and-realtime.md)
- [terminal-session-manager.md](./architecture/terminal-session-manager.md)
- [storage-and-observability.md](./architecture/storage-and-observability.md)
- [deployment-and-runtime.md](./architecture/deployment-and-runtime.md)

## 11. 需求追踪矩阵

| 一级需求 ID | 关键实现模块 | 关键设计点 |
| --- | --- | --- |
| `REQ-F-01` | Auth Service, Session Store | 登录、登出、页面与 API 保护、Attach Token |
| `REQ-F-02` | Session Manager, Tmux Adapter | 创建、查询、恢复、关闭终端会话 |
| `REQ-F-03` | Web App, Session Manager | 多终端标签页、列表、并发隔离 |
| `REQ-F-04` | Web App, WebSocket Gateway | 终端渲染、输入输出、resize |
| `REQ-F-05` | WebSocket Gateway, Tmux Adapter | 断线重连、重新附着、状态恢复 |
| `REQ-F-06` | Session Manager | 手动关闭、退出感知、状态区分 |
| `REQ-F-07` | Tmux Adapter, Runtime Config | shell、cwd、env、平台差异 |
| `REQ-F-08` | Audit Logger, SQLite | 关键事件与异常审计 |
| `REQ-T-01` | Runtime Packaging | 单机部署、守护启动 |
| `REQ-T-02` | 整体模块划分 | 前端、API、WebSocket、Session、Tmux、存储 |
| `REQ-T-03` | Tmux Backend | PTY 真实交互、detach/attach |
| `REQ-T-04` | HTTP + WebSocket | 控制流和数据流拆分 |
| `REQ-T-05` | Auth + Security | Cookie、鉴权中间件、限流、HTTPS |
| `REQ-T-06` | SQLite + Tmux | 元数据与运行态双持久化 |
| `REQ-T-07` | Resource Guard | 数量限制、异常恢复、输出控制 |
| `REQ-T-08` | Platform Adapter | macOS/Linux/WSL 适配 |
| `REQ-T-09` | Frontend Terminal UI | xterm.js、状态反馈、桌面浏览器支持 |
| `REQ-T-10` | Logging + Health | 结构化日志、健康检查、诊断 |
| `REQ-N-01` | Gateway + Frontend | 快速恢复与低延迟交互 |
| `REQ-N-02` | Tmux + Isolation | 单会话故障隔离、后台持续运行 |
| `REQ-N-03` | Auth Boundary | 未授权访问拦截、敏感信息保护 |
| `REQ-N-04` | Module Boundary | 后续可扩展文件、任务、AI 能力 |

## 12. 实施任务映射

| 任务 ID | 任务名称 | 状态 | 主要关联模块 | 任务文档 |
| --- | --- | --- | --- | --- |
| `TASK-001` | 文档治理与任务体系初始化 | 已归档 | 需求治理、架构治理、任务流转 | [documentation_governance_bootstrap_20260403_071416.md](./achieved_tasks/documentation_governance_bootstrap_20260403_071416.md) |
| `TASK-002` | 服务基础骨架与运行时初始化 | 已归档 | API 入口、配置、日志、健康检查 | [service_runtime_foundation_20260403_071409.md](./achieved_tasks/service_runtime_foundation_20260403_071409.md) |
| `TASK-003` | 登录鉴权与访问控制实现 | 已归档 | Auth Service, Session Store | [authentication_and_access_control_20260403_071410.md](./achieved_tasks/authentication_and_access_control_20260403_071410.md) |
| `TASK-004` | 终端会话管理与 tmux 集成实现 | 已归档 | Session Manager, Tmux Adapter | [terminal_session_manager_20260403_071411.md](./achieved_tasks/terminal_session_manager_20260403_071411.md) |
| `TASK-005` | 实时终端网关与协议实现 | 已归档 | WebSocket Gateway, Bridge PTY | [realtime_gateway_and_protocol_20260403_071412.md](./achieved_tasks/realtime_gateway_and_protocol_20260403_071412.md) |
| `TASK-006` | 前端工作台与多终端界面实现 | 已归档 | Web App, Terminal UI | [web_terminal_workspace_20260403_071413.md](./achieved_tasks/web_terminal_workspace_20260403_071413.md) |
| `TASK-007` | 存储、日志与健康检查实现 | 已归档 | SQLite, Audit Logger, Health | [storage_logging_and_health_20260403_071414.md](./achieved_tasks/storage_logging_and_health_20260403_071414.md) |
| `TASK-008` | 部署打包与跨平台验证 | 阻塞 | Runtime Packaging, Platform Adapter | [deployment_and_platform_validation_20260403_071415.md](./tasks/deployment_and_platform_validation_20260403_071415.md) |
| `TASK-009` | 现状盘点与需求差距分析 | 进行中 | 需求对齐、阶段差距、任务重排 | [implementation_gap_analysis_20260403_231025.md](./tasks/implementation_gap_analysis_20260403_231025.md) |
| `TASK-010` | 验证矩阵与跨平台补测计划 | 待开始 | 验证矩阵、平台补测计划 | [verification_matrix_and_platform_plan_20260403_231026.md](./tasks/verification_matrix_and_platform_plan_20260403_231026.md) |
| `TASK-011` | 交付文档收口与操作指引整理 | 进行中 | README、主文档索引、交接文档 | [documentation_handoff_cleanup_20260403_231027.md](./tasks/documentation_handoff_cleanup_20260403_231027.md) |
| `TASK-071` | 工作台路由恢复与菜单 URL 尾缀 | 进行中 | Runtime Routing, Web App | [workspace_route_restore_and_menu_url_suffix_20260408_111722.md](./tasks/workspace_route_restore_and_menu_url_suffix_20260408_111722.md) |
| `TASK-072` | SQLite 到 PostgreSQL 迁移与 PRD 发布 | 已归档 | Storage Migration, Runtime Packaging | [sqlite_to_postgres_migration_and_prd_publish_20260408_112859.md](./achieved_tasks/sqlite_to_postgres_migration_and_prd_publish_20260408_112859.md) |
| `TASK-012` | 工作台文件模式与交互优化实现 | 已归档 | Web App, File API, Auth Dialog | [workspace_file_mode_and_ui_refinements_20260404_001316.md](./achieved_tasks/workspace_file_mode_and_ui_refinements_20260404_001316.md) |
| `TASK-013` | 工作台 Finder 文件视图与编辑器侧车增强 | 已归档 | Web App, File API, code-server Sidecar | [workspace_file_mode_and_editor_sidecar_20260404_061918.md](./achieved_tasks/workspace_file_mode_and_editor_sidecar_20260404_061918.md) |
| `TASK-014` | code-server 接通与工作目录交互收口 | 已归档 | code-server Sidecar, Web App, File API | [workspace_code_server_and_workdir_refinement_20260404_064352.md](./achieved_tasks/workspace_code_server_and_workdir_refinement_20260404_064352.md) |
| `TASK-015` | 同端口编辑器代理、工作目录沙箱与系统配置收口 | 已归档 | code-server Proxy, Workspace Sandbox, System Settings | [editor_proxy_workspace_sandbox_and_system_config_20260404_070338.md](./achieved_tasks/editor_proxy_workspace_sandbox_and_system_config_20260404_070338.md) |
| `TASK-016` | 工作台视觉收口与 shell 工作目录边界修复 | 已归档 | Web App, Workspace Sandbox | [workspace_visual_refresh_and_shell_boundary_20260404_075135.md](./achieved_tasks/workspace_visual_refresh_and_shell_boundary_20260404_075135.md) |
| `TASK-017` | 终端级 ACL 与命令历史修复 | 已归档 | Auth ACL, Session Manager, Workspace Sandbox, Web App | [terminal_acl_and_history_fix_20260404_082900.md](./achieved_tasks/terminal_acl_and_history_fix_20260404_082900.md) |
| `TASK-018` | 运行时前缀、用户资料与终端交互增强 | 已归档 | Runtime Routing, Auth Service, Workspace Sandbox, Web App, Packaging | [runtime_prefix_user_profile_and_shell_ux_20260404_085200.md](./achieved_tasks/runtime_prefix_user_profile_and_shell_ux_20260404_085200.md) |
| `TASK-019` | 终端特殊键链路与补全硬化 | 已归档 | Web App, WebSocket Gateway, Session Manager, Workspace Sandbox | [terminal_special_key_and_completion_hardening_20260404_095606.md](./achieved_tasks/terminal_special_key_and_completion_hardening_20260404_095606.md) |
| `TASK-020` | 终端运行模式收口与会话列表精简 | 已归档 | Web App, Session Manager, Workspace Sandbox, Runtime API | [session_runtime_mode_and_sidebar_refinement_20260404_103500.md](./achieved_tasks/session_runtime_mode_and_sidebar_refinement_20260404_103500.md) |
| `TASK-021` | 终端交互收口与系统配置管理页重构 | 已归档 | Web App, Session Manager, Audit API, Auth Service | [terminal_ux_admin_console_and_audit_refresh_20260404_105801.md](./achieved_tasks/terminal_ux_admin_console_and_audit_refresh_20260404_105801.md) |
| `TASK-022` | 会话列表排序与系统配置交互收口 | 已归档 | Web App, Session Manager, Auth Service, Runtime Routing | [session_list_user_modal_and_permission_refinement_20260404_112805.md](./achieved_tasks/session_list_user_modal_and_permission_refinement_20260404_112805.md) |
| `TASK-023` | small-project-delivery 复盘与建议沉淀 | 已归档 | Delivery Method, Documentation Handoff | [skill_delivery_advice_20260404_115742.md](./achieved_tasks/skill_delivery_advice_20260404_115742.md) |
| `TASK-024` | 文件模式会话工作目录对齐修复 | 已归档 | Web App, File Mode, Session Binding | [file_mode_session_root_alignment_20260404_122013.md](./achieved_tasks/file_mode_session_root_alignment_20260404_122013.md) |
| `TASK-025` | 工作台代理、传输与系统配置交互收口 | 已归档 | Web App, File API, Session Manager, Runtime Routing, Auth Console | [workspace_proxy_transfer_and_system_config_refinement_20260404_145136.md](./achieved_tasks/workspace_proxy_transfer_and_system_config_refinement_20260404_145136.md) |
| `TASK-026` | 工作台上下文能力刷新与快捷命令缓冲修复 | 已归档 | Web App, Terminal Input Tracking, Workspace Context | [workspace_capability_refresh_20260404_161314.md](./achieved_tasks/workspace_capability_refresh_20260404_161314.md) |
| `TASK-027` | 角色权限、配置迁移与 PRD 发布约束收口 | 已归档 | Auth Service, Role Model, Config Bundle Import/Export, Web App, Packaging | [role_based_access_import_export_and_prd_delivery_20260404_170112.md](./achieved_tasks/role_based_access_import_export_and_prd_delivery_20260404_170112.md) |
| `TASK-028` | 多服务代理配置扩展 | 已归档 | Web App, Session Manager, Proxy Routing, Config Bundle Import/Export | [multi_service_proxy_configs_20260404_193000.md](./achieved_tasks/multi_service_proxy_configs_20260404_193000.md) |
| `TASK-029` | PRD 终端 UTF-8 Locale 修复 | 已归档 | Deployment Runtime, Tmux Adapter, Workspace Sandbox | [prd_terminal_utf8_locale_fix_20260404_194600.md](./achieved_tasks/prd_terminal_utf8_locale_fix_20260404_194600.md) |
| `TASK-030` | 发布生产 Skill 整理 | 已归档 | Delivery Method, Deployment Handoff | [publish_production_skill_20260404_200537.md](./achieved_tasks/publish_production_skill_20260404_200537.md) |
| `TASK-031` | 系统配置侧栏 Catalyst 风格收口 | 已归档 | Web App, Auth Console UX | [settings_sidebar_catalyst_refresh_20260404_201103.md](./achieved_tasks/settings_sidebar_catalyst_refresh_20260404_201103.md) |
| `TASK-032` | 系统配置菜单 Settings 页对齐 | 已归档 | Web App, Auth Console UX | [settings_sidebar_settings_page_alignment_20260404_203751.md](./achieved_tasks/settings_sidebar_settings_page_alignment_20260404_203751.md) |
| `TASK-033` | 角色成员与权限管理台重构 | 已归档 | Web App, Auth Service, Role Model, Auth Console UX | [role_member_and_permission_console_refactor_20260404_204655.md](./achieved_tasks/role_member_and_permission_console_refactor_20260404_204655.md) |
| `TASK-034` | 成员角色添加用户支持 | 已归档 | Web App, Auth Service, Role Model | [member_role_assignment_support_20260404_215117.md](./achieved_tasks/member_role_assignment_support_20260404_215117.md) |
| `TASK-035` | 系统配置页头与角色成员交互修复 | 已归档 | Web App, Auth Console UX | [settings_console_header_and_role_member_fix_20260404_220146.md](./achieved_tasks/settings_console_header_and_role_member_fix_20260404_220146.md) |
| `TASK-036` | 多角色用户编辑与系统配置菜单收口 | 已归档 | Web App, Auth Service, Role Model, Auth Console UX | [multi_role_user_edit_and_settings_menu_refinement_20260404_221444.md](./achieved_tasks/multi_role_user_edit_and_settings_menu_refinement_20260404_221444.md) |
| `TASK-037` | 权限管理三层权限梳理与系统配置菜单配色重设 | 已归档 | Web App, Auth Console UX, Terminal ACL | [permission_console_workspace_and_terminal_acl_20260404_224921.md](./achieved_tasks/permission_console_workspace_and_terminal_acl_20260404_224921.md) |
| `TASK-038` | 用户列表删除入口与次级按钮视觉收口 | 已归档 | Web App, Auth Console UX | [user_delete_entry_and_secondary_button_refinement_20260404_233825.md](./achieved_tasks/user_delete_entry_and_secondary_button_refinement_20260404_233825.md) |
| `TASK-039` | 健康检查基础路径对齐 | 已归档 | Web App, Runtime Routing, Observability | [healthcheck_base_path_alignment_20260404_234931.md](./achieved_tasks/healthcheck_base_path_alignment_20260404_234931.md) |
| `TASK-040` | 自指代理前缀与工作台基础路径收口 | 已归档 | Web App, Runtime Routing, Proxy Routing | [self_proxy_base_path_canonicalization_20260405_001044.md](./achieved_tasks/self_proxy_base_path_canonicalization_20260405_001044.md) |
| `TASK-041` | dagent 代理端口冲突修复 | 已归档 | Runtime Routing, Proxy Routing, External Dev Service Integration | [dagent_proxy_port_conflict_resolution_20260405_060205.md](./achieved_tasks/dagent_proxy_port_conflict_resolution_20260405_060205.md) |
| `TASK-042` | 工作台顶栏动作统一与代理入口收口 | 已归档 | Web App, Workspace UX | [workspace_action_bar_unification_20260405_061815.md](./achieved_tasks/workspace_action_bar_unification_20260405_061815.md) |
| `TASK-043` | 次级按钮浅底可读性修复 | 已归档 | Web App, Workspace UX | [secondary_button_contrast_fix_20260405_063054.md](./achieved_tasks/secondary_button_contrast_fix_20260405_063054.md) |
| `TASK-044` | 系统级代理配置迁移与终端代理入口下线 | 已归档 | Runtime Routing, System Settings, Config Bundle, Web App | [system_service_proxy_configuration_20260405_064751.md](./achieved_tasks/system_service_proxy_configuration_20260405_064751.md) |
| `TASK-045` | 系统代理区块显性化与浅底按钮对比度续修 | 已归档 | Web App, System Settings, Workspace UX | [system_proxy_visibility_and_button_contrast_20260405_072308.md](./achieved_tasks/system_proxy_visibility_and_button_contrast_20260405_072308.md) |
| `TASK-046` | 移动端终端窗口高度抬升 | 已归档 | Web App, Responsive Workspace UX | [mobile_terminal_height_20260405_082453.md](./achieved_tasks/mobile_terminal_height_20260405_082453.md) |
| `TASK-047` | 工作台 UI 收口与终端外网服务地址 | 已归档 | Web App, Session Metadata, Config Bundle, Responsive Workspace UX | [workspace_ui_and_terminal_external_url_20260405_171950.md](./achieved_tasks/workspace_ui_and_terminal_external_url_20260405_171950.md) |
| `TASK-048` | 角色权限矩阵与次级按钮样式调整 | 已归档 | Auth Service, Web App, Auth Console UX | [role_permission_matrix_and_secondary_style_20260405_181101.md](./achieved_tasks/role_permission_matrix_and_secondary_style_20260405_181101.md) |
| `TASK-049` | 权限页角色搜索与角色级终端 ACL | 已归档 | Auth Service, Web App, Auth Console UX, Terminal ACL | [permission_role_search_and_role_terminal_acl_20260405_184600.md](./achieved_tasks/permission_role_search_and_role_terminal_acl_20260405_184600.md) |
| `TASK-050` | 权限页压缩与激活终端标签指示 | 已归档 | Web App, Auth Console UX, Terminal ACL | [permission_compaction_and_active_tab_indicator_20260405_200841.md](./achieved_tasks/permission_compaction_and_active_tab_indicator_20260405_200841.md) |
| `TASK-051` | 角色成员搜索与终端生命周期权限收口 | 已归档 | Auth Service, Web App, Auth Console UX, Terminal ACL | [role_member_search_and_terminal_lifecycle_acl_20260405_210435.md](./achieved_tasks/role_member_search_and_terminal_lifecycle_acl_20260405_210435.md) |
| `TASK-052` | 工作台按钮显隐与会话权限防越权收口 | 已归档 | Web App, Auth Service, Terminal ACL, WebSocket Gateway | [workspace_button_visibility_and_session_guardrails_20260405_220152.md](./achieved_tasks/workspace_button_visibility_and_session_guardrails_20260405_220152.md) |

## 13. 当前阶段范围

### 13.1 纳入 MVP

- 单用户登录
- 本机单实例部署
- 浏览器终端工作台
- 多终端会话管理
- 断线重连与重新附着
- SQLite 元数据存储
- `tmux` 会话持久化
- macOS / Linux / WSL 支持

当前实现进度：

- macOS 本地 MVP 主链路已打通
- 登录、建会话、WebSocket attach、detach、手动 close 已完成验证
- 工作台文件模式、右键文件操作、目录安全边界和多行启动命令已补齐
- 当前 macOS 宿主机已安装并接通 `code-server`，编辑器侧车通过同端口代理复用工作台登录态，无需二次密码
- 当前实现已补齐系统配置、多用户与权限配置，以及工作目录沙箱
- 当前工作台已收口为“终端主舞台 + 独立文件模式 + 全屏系统配置中心”，并补齐品牌标识与系统介绍页
- 当前实现已补齐终端级共享 ACL，支持按角色配置可访问终端及其终端/文件明细权限；受限 shell 也已恢复上键历史能力
- 当前实现已补齐 `/remote/` 基础路径、首次改密、工作目录自动创建、Codex 推荐命令模板和四平台发布打包脚本
- 当前实现已完成终端特殊键链路硬化；浏览器侧上下键不再在普通 shell 中回显 `^[[A`，zsh 受限 shell 显式加载 `complist` 并绑定 `Tab` / `Shift-Tab`
- 当前实现已补齐终端列表搜索、拖拽排序、状态灯和右键操作
- 当前实现已收口为固定开发工具兼容终端环境，并补齐会话前置排序、分页用户目录弹窗、权限页用户搜索与一键终端授权
- 当前仓库已补充 `small-project-delivery` 复盘建议文档，用于指导后续类似项目在 scope 升级时从轻量会话包切换到正式任务与验证体系
- 当前文件模式已修复会话对齐行为，用户从终端模式切入文件模式时会回到对应会话的工作目录根
- 当前实现已补齐终端快捷上传下载、顶部基于实时目录的 `VS Code 打开`、会话级开发代理，以及系统配置中心内的系统配置页与搜索式权限选人入口
- 当前实现已修复工作台动作区上下文刷新与快捷命令缓冲污染问题；顶部按钮会随当前会话即时刷新，`u` / `d <path>` 不再受 `xterm` 控制序列干扰
- 当前实现已补齐角色模型、随机强密码新建用户、配置导出导入预览、全屏终端配置和 PRD 发布约定；系统配置现支持角色配置与环境迁移
- 当前实现已把开发服务代理扩展为单会话多条代理配置，代理路径集合通过独立数据模型管理，顶部代理地址按当前会话展示列表，并修复根路径代理入口沿用登录态
- 当前 PRD 发布链路已补齐 UTF-8 locale 注入；`launchd` 启动服务、tmux 新会话和受控 shell 都会显式携带 UTF-8 locale，避免中文乱码
- 当前仓库已补充 `publish-production` skill，用于把“发布”语义收口到当前 mac 主机、`launchd`、端口 `10002` 的标准操作
- 当前 macOS 实现已修复 `cd ..` 越过工作目录根后导致真实 cwd 失效的问题
- 当前用户管理列表已补齐直接删除入口，非 `admin` 用户无需进入编辑弹窗即可删除；系统配置内普通次级按钮也已统一为轻量透明底色
- 当前健康检查接口已统一跟随工作台基础路径；默认部署应通过 `/remote/healthz` 和 `/remote/readyz` 验证，而不再混用根路径
- 当前开发服务代理已补齐自指前缀收口；当 `/dagent` 一类代理前缀实际回指当前服务自身端口时，命中的 `/dagent/remote/...` 会重新 canonical 到 `/remote/...`
- 当前 `dagent` Web 已从冲突的 `10002` 迁到独立本地端口，并与 `/dagent`、`/dagent-apis` 代理目标保持一致；`10002` 现只保留给 `remote` PRD
- 当前工作台顶栏动作区已统一按钮视觉语言，顶部代理入口也已收口为单个主入口，避免按钮区和代理区同时堆叠过多元素
- 当前浅色内容区里的次级按钮已统一为浅底深字，`清空`、`取消` 等按钮不再出现低对比度；暗色侧栏页脚保留独立高对比按钮样式
- 当前开发服务代理已从会话级配置迁移到系统配置层，系统代理支持多条“路径 -> 完整目标 URL”映射；终端配置弹窗不再维护代理，旧代理会在升级时自动迁入系统代理表
- 当前系统配置页已把系统代理配置抬升为独立区块，并在空配置时保留空白编辑行；“返回工作台”与浅灰底次级按钮也已继续收口到高对比样式
- 当前移动端工作台已为终端主舞台补齐独立最小高度约束，窄屏下终端区域会保留更高的可视面积
- 当前终端配置已支持保存会话级外网服务地址，并在终端工具栏展示独立“外网服务”入口；该字段只做快捷跳转，不参与系统代理转发
- 当前角色权限矩阵已收口为“菜单权限 / 页面操作权限 / 终端会话查看新增 + 会话级 ACL”模型；`member` 默认仅开放终端会话、系统介绍和我的信息相关能力，共享终端访问需同时满足角色级权限和会话 ACL 双层校验
- 当前权限管理页已移除冗余英文辅助标题，角色切换改为“搜索 + 下拉选择”交互；角色编辑弹窗中的成员列表也支持搜索后直接加人；工作台内终端会话权限现按角色维护，角色即使暂未绑定用户也可预先配置逐会话 ACL，且重开与结束已合并为单个生命周期权限位
- 当前工作台中的“新建终端 / 文件模式 / VS Code 打开”等按钮已按权限直接隐藏；服务端对会话列表、附着、文件模式和编辑器调用继续执行全局会话查看权限与具体会话 ACL 的双层校验
- 当前工作阶段已从核心实现切换为分析、验证与交付收口
- Linux / WSL 的实机部署验证仍待完成，验证矩阵和文档收口作为并行工作推进

### 13.2 暂缓到后续版本

- 第三方 SSO
- 多用户协作
- 终端输出审计回放
- 公网场景下的复杂安全策略

## 14. 设计结论

本系统最关键的架构结论是：

1. 终端会话必须由服务端托管，不能绑在浏览器连接上。
2. 使用 `tmux` 作为终端运行后端，是满足“页面关闭终端不关闭”要求的最直接方案。
3. 使用 HTTP 负责管理动作，使用 WebSocket 负责终端流，是最清晰的控制面/数据面拆分。
4. 使用 SQLite 存元数据、`tmux` 存运行态，可以在 MVP 阶段以较低复杂度形成闭环。
