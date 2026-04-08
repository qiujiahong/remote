# 远程开发助手需求文档

## 1. 文档说明

- 文档目标：沉淀远程开发助手的产品需求、技术需求和范围边界
- 当前版本：`v0.4`
- 适用范围：macOS、Linux、Windows WSL
- 文档结构：主文档维护需求总表，子文档维护详细需求项
- 任务跟踪：活动任务位于 `docs/tasks/`，已归档任务位于 `docs/achieved_tasks/`

### 1.1 状态定义

为满足“每个需求都要有 ID 号和完成状态”，本需求文档统一使用以下状态：

- `已确认（MVP）`：需求已确认，纳入第一版交付范围
- `已确认（后续）`：需求已确认，但不纳入第一版交付
- `暂缓`：需求已识别，但当前阶段不进入详细实现范围

## 2. 项目目标与使用场景

### 2.1 项目目标

开发一个部署在本机环境中的远程开发助手，运行位置包括：

- macOS 系统
- Linux 系统
- Windows 的 WSL 环境

用户通过浏览器访问该系统后，可以安全地使用主机终端，并满足以下核心目标：

1. 支持同时打开多个终端会话。
2. 浏览器页面关闭、刷新或短时断线时，终端进程继续运行。
3. 终端仅在用户手动关闭或 shell 自然退出时结束。
4. 用户必须登录后才能访问页面和终端能力。

### 2.2 典型场景

1. 用户在本机启动远程开发助手服务。
2. 用户通过本机或局域网浏览器访问服务地址。
3. 用户登录后进入工作台。
4. 用户创建多个终端会话执行不同任务。
5. 浏览器关闭后，任务继续在后台终端中运行。
6. 用户重新打开页面并登录后，可以继续附着到原有终端会话。

### 2.3 核心约束

- 浏览器连接生命周期不能等同于终端生命周期。
- 所有终端能力必须处于认证和授权控制之下。
- 第一阶段优先做单机闭环，不先追求复杂协作能力。

## 3. 功能需求

### 3.1 用户认证与访问控制

| ID | 需求名称 | 状态 | 说明 | 子文档 |
| --- | --- | --- | --- | --- |
| `REQ-F-01` | 用户认证与访问控制 | 已确认（MVP） | 用户需登录后才能访问页面、API 和终端连接 | [auth-and-access.md](./requirements/auth-and-access.md) |

### 3.2 终端会话管理

| ID | 需求名称 | 状态 | 说明 | 子文档 |
| --- | --- | --- | --- | --- |
| `REQ-F-02` | 终端会话管理 | 已确认（MVP） | 支持创建、查询、恢复和关闭终端会话 | [terminal-session-and-lifecycle.md](./requirements/terminal-session-and-lifecycle.md) |

### 3.3 多终端并发

| ID | 需求名称 | 状态 | 说明 | 子文档 |
| --- | --- | --- | --- | --- |
| `REQ-F-03` | 多终端并发 | 已确认（MVP） | 同一用户可同时管理多个相互隔离的终端会话 | [web-terminal-and-realtime.md](./requirements/web-terminal-and-realtime.md) |

### 3.4 浏览器终端交互

| ID | 需求名称 | 状态 | 说明 | 子文档 |
| --- | --- | --- | --- | --- |
| `REQ-F-04` | 浏览器终端交互 | 已确认（MVP） | 浏览器内提供完整终端交互体验 | [web-terminal-and-realtime.md](./requirements/web-terminal-and-realtime.md) |

### 3.5 断线重连与状态恢复

| ID | 需求名称 | 状态 | 说明 | 子文档 |
| --- | --- | --- | --- | --- |
| `REQ-F-05` | 断线重连与状态恢复 | 已确认（MVP） | 浏览器断线、刷新后可重新连接已有终端会话 | [web-terminal-and-realtime.md](./requirements/web-terminal-and-realtime.md) |

### 3.6 终端生命周期控制

| ID | 需求名称 | 状态 | 说明 | 子文档 |
| --- | --- | --- | --- | --- |
| `REQ-F-06` | 终端生命周期控制 | 已确认（MVP） | 终端结束与连接断开必须明确区分 | [terminal-session-and-lifecycle.md](./requirements/terminal-session-and-lifecycle.md) |

### 3.7 环境与执行上下文

| ID | 需求名称 | 状态 | 说明 | 子文档 |
| --- | --- | --- | --- | --- |
| `REQ-F-07` | 环境与执行上下文 | 已确认（MVP） | 支持平台差异、默认目录和默认 shell 配置 | [terminal-session-and-lifecycle.md](./requirements/terminal-session-and-lifecycle.md) |

### 3.8 审计与日志

| ID | 需求名称 | 状态 | 说明 | 子文档 |
| --- | --- | --- | --- | --- |
| `REQ-F-08` | 审计与日志 | 已确认（MVP） | 记录关键操作事件和异常 | [storage-and-observability.md](./requirements/storage-and-observability.md) |

## 4. 技术需求

### 4.1 部署形态

| ID | 需求名称 | 状态 | 说明 | 子文档 |
| --- | --- | --- | --- | --- |
| `REQ-T-01` | 部署形态 | 已确认（MVP） | 支持 macOS、Linux、WSL 的单机部署与守护运行 | [deployment-and-platform.md](./requirements/deployment-and-platform.md) |

### 4.2 总体架构

| ID | 需求名称 | 状态 | 说明 | 子文档 |
| --- | --- | --- | --- | --- |
| `REQ-T-02` | 总体架构 | 已确认（MVP） | 系统应拆分为前端、API、实时通信、会话管理、终端适配和存储层 | [system-architecture-constraints.md](./requirements/system-architecture-constraints.md) |

### 4.3 终端实现要求

| ID | 需求名称 | 状态 | 说明 | 子文档 |
| --- | --- | --- | --- | --- |
| `REQ-T-03` | 终端实现要求 | 已确认（MVP） | 必须基于 PTY，支持浏览器连接与终端进程解耦 | [terminal-session-and-lifecycle.md](./requirements/terminal-session-and-lifecycle.md) |

### 4.4 通信协议

| ID | 需求名称 | 状态 | 说明 | 子文档 |
| --- | --- | --- | --- | --- |
| `REQ-T-04` | 通信协议 | 已确认（MVP） | 管理动作用 HTTP，终端流使用 WebSocket | [web-terminal-and-realtime.md](./requirements/web-terminal-and-realtime.md) |

### 4.5 认证与安全

| ID | 需求名称 | 状态 | 说明 | 子文档 |
| --- | --- | --- | --- | --- |
| `REQ-T-05` | 认证与安全 | 已确认（MVP） | 认证需覆盖页面、接口和终端流，具备基础安全能力 | [auth-and-access.md](./requirements/auth-and-access.md) |

### 4.6 会话状态持久化

| ID | 需求名称 | 状态 | 说明 | 子文档 |
| --- | --- | --- | --- | --- |
| `REQ-T-06` | 会话状态持久化 | 已确认（MVP） | 保存终端元数据并支持断线后会话保留 | [storage-and-observability.md](./requirements/storage-and-observability.md) |

### 4.7 进程与资源管理

| ID | 需求名称 | 状态 | 说明 | 子文档 |
| --- | --- | --- | --- | --- |
| `REQ-T-07` | 进程与资源管理 | 已确认（MVP） | 追踪终端进程状态并限制资源使用 | [terminal-session-and-lifecycle.md](./requirements/terminal-session-and-lifecycle.md) |

### 4.8 跨平台兼容性

| ID | 需求名称 | 状态 | 说明 | 子文档 |
| --- | --- | --- | --- | --- |
| `REQ-T-08` | 跨平台兼容性 | 已确认（MVP） | 对 macOS、Linux、WSL 做路径、shell 和运行差异适配 | [deployment-and-platform.md](./requirements/deployment-and-platform.md) |

### 4.9 前端技术要求

| ID | 需求名称 | 状态 | 说明 | 子文档 |
| --- | --- | --- | --- | --- |
| `REQ-T-09` | 前端技术要求 | 已确认（MVP） | 前端需支持终端模拟、多终端管理和错误反馈 | [web-terminal-and-realtime.md](./requirements/web-terminal-and-realtime.md) |

### 4.10 可观测性与运维

| ID | 需求名称 | 状态 | 说明 | 子文档 |
| --- | --- | --- | --- | --- |
| `REQ-T-10` | 可观测性与运维 | 已确认（MVP） | 结构化日志、健康检查和诊断能力 | [storage-and-observability.md](./requirements/storage-and-observability.md) |

## 5. 非功能需求

### 5.1 可用性

| ID | 需求名称 | 状态 | 说明 | 子文档 |
| --- | --- | --- | --- | --- |
| `REQ-N-01` | 可用性 | 已确认（MVP） | 页面刷新后应快速恢复终端连接，交互应低延迟 | [web-terminal-and-realtime.md](./requirements/web-terminal-and-realtime.md) |

### 5.2 稳定性

| ID | 需求名称 | 状态 | 说明 | 子文档 |
| --- | --- | --- | --- | --- |
| `REQ-N-02` | 稳定性 | 已确认（MVP） | 单个终端异常不能拖垮整个服务 | [terminal-session-and-lifecycle.md](./requirements/terminal-session-and-lifecycle.md) |

### 5.3 安全性

| ID | 需求名称 | 状态 | 说明 | 子文档 |
| --- | --- | --- | --- | --- |
| `REQ-N-03` | 安全性 | 已确认（MVP） | 必须避免未授权访问主机终端与敏感信息泄露 | [auth-and-access.md](./requirements/auth-and-access.md) |

### 5.4 可扩展性

| ID | 需求名称 | 状态 | 说明 | 子文档 |
| --- | --- | --- | --- | --- |
| `REQ-N-04` | 可扩展性 | 已确认（MVP） | 后续需可扩展文件管理、任务面板、AI 助手等能力 | [deployment-and-platform.md](./requirements/deployment-and-platform.md) |

## 6. 范围边界

### 6.1 当前阶段优先实现

| ID | 需求名称 | 状态 | 说明 |
| --- | --- | --- | --- |
| `REQ-S-01` | MVP 交付范围 | 已确认（MVP） | 登录鉴权、单机部署、多终端会话、浏览器终端交互、断线重连、会话持久化 |

### 6.2 当前阶段可暂缓

| ID | 需求名称 | 状态 | 说明 |
| --- | --- | --- | --- |
| `REQ-S-02` | 非 MVP 范围 | 暂缓 | 第三方 SSO、多用户协作、命令审计回放、公网复杂安全策略 |

## 7. 需求子文档

- [auth-and-access.md](./requirements/auth-and-access.md)
- [system-architecture-constraints.md](./requirements/system-architecture-constraints.md)
- [terminal-session-and-lifecycle.md](./requirements/terminal-session-and-lifecycle.md)
- [web-terminal-and-realtime.md](./requirements/web-terminal-and-realtime.md)
- [storage-and-observability.md](./requirements/storage-and-observability.md)
- [deployment-and-platform.md](./requirements/deployment-and-platform.md)

## 8. 任务跟踪

### 8.1 活动任务目录

- [TASK_TEMPLATE.md](./tasks/TASK_TEMPLATE.md)
- [deployment_and_platform_validation_20260403_071415.md](./tasks/deployment_and_platform_validation_20260403_071415.md)
- [implementation_gap_analysis_20260403_231025.md](./tasks/implementation_gap_analysis_20260403_231025.md)
- [verification_matrix_and_platform_plan_20260403_231026.md](./tasks/verification_matrix_and_platform_plan_20260403_231026.md)
- [documentation_handoff_cleanup_20260403_231027.md](./tasks/documentation_handoff_cleanup_20260403_231027.md)
- [workspace_route_restore_and_menu_url_suffix_20260408_111722.md](./tasks/workspace_route_restore_and_menu_url_suffix_20260408_111722.md)

### 8.2 已归档任务

- [documentation_governance_bootstrap_20260403_071416.md](./achieved_tasks/documentation_governance_bootstrap_20260403_071416.md)
- [service_runtime_foundation_20260403_071409.md](./achieved_tasks/service_runtime_foundation_20260403_071409.md)
- [authentication_and_access_control_20260403_071410.md](./achieved_tasks/authentication_and_access_control_20260403_071410.md)
- [terminal_session_manager_20260403_071411.md](./achieved_tasks/terminal_session_manager_20260403_071411.md)
- [realtime_gateway_and_protocol_20260403_071412.md](./achieved_tasks/realtime_gateway_and_protocol_20260403_071412.md)
- [web_terminal_workspace_20260403_071413.md](./achieved_tasks/web_terminal_workspace_20260403_071413.md)
- [storage_logging_and_health_20260403_071414.md](./achieved_tasks/storage_logging_and_health_20260403_071414.md)
- [workspace_file_mode_and_ui_refinements_20260404_001316.md](./achieved_tasks/workspace_file_mode_and_ui_refinements_20260404_001316.md)
- [workspace_file_mode_and_editor_sidecar_20260404_061918.md](./achieved_tasks/workspace_file_mode_and_editor_sidecar_20260404_061918.md)
- [workspace_code_server_and_workdir_refinement_20260404_064352.md](./achieved_tasks/workspace_code_server_and_workdir_refinement_20260404_064352.md)
- [editor_proxy_workspace_sandbox_and_system_config_20260404_070338.md](./achieved_tasks/editor_proxy_workspace_sandbox_and_system_config_20260404_070338.md)
- [workspace_visual_refresh_and_shell_boundary_20260404_075135.md](./achieved_tasks/workspace_visual_refresh_and_shell_boundary_20260404_075135.md)
- [terminal_acl_and_history_fix_20260404_082900.md](./achieved_tasks/terminal_acl_and_history_fix_20260404_082900.md)
- [runtime_prefix_user_profile_and_shell_ux_20260404_085200.md](./achieved_tasks/runtime_prefix_user_profile_and_shell_ux_20260404_085200.md)
- [terminal_special_key_and_completion_hardening_20260404_095606.md](./achieved_tasks/terminal_special_key_and_completion_hardening_20260404_095606.md)
- [session_runtime_mode_and_sidebar_refinement_20260404_103500.md](./achieved_tasks/session_runtime_mode_and_sidebar_refinement_20260404_103500.md)
- [terminal_ux_admin_console_and_audit_refresh_20260404_105801.md](./achieved_tasks/terminal_ux_admin_console_and_audit_refresh_20260404_105801.md)
- [session_list_user_modal_and_permission_refinement_20260404_112805.md](./achieved_tasks/session_list_user_modal_and_permission_refinement_20260404_112805.md)
- [skill_delivery_advice_20260404_115742.md](./achieved_tasks/skill_delivery_advice_20260404_115742.md)
- [file_mode_session_root_alignment_20260404_122013.md](./achieved_tasks/file_mode_session_root_alignment_20260404_122013.md)
- [workspace_proxy_transfer_and_system_config_refinement_20260404_145136.md](./achieved_tasks/workspace_proxy_transfer_and_system_config_refinement_20260404_145136.md)
- [workspace_capability_refresh_20260404_161314.md](./achieved_tasks/workspace_capability_refresh_20260404_161314.md)
- [role_based_access_import_export_and_prd_delivery_20260404_170112.md](./achieved_tasks/role_based_access_import_export_and_prd_delivery_20260404_170112.md)
- [multi_service_proxy_configs_20260404_193000.md](./achieved_tasks/multi_service_proxy_configs_20260404_193000.md)
- [prd_terminal_utf8_locale_fix_20260404_194600.md](./achieved_tasks/prd_terminal_utf8_locale_fix_20260404_194600.md)
- [publish_production_skill_20260404_200537.md](./achieved_tasks/publish_production_skill_20260404_200537.md)
- [settings_sidebar_catalyst_refresh_20260404_201103.md](./achieved_tasks/settings_sidebar_catalyst_refresh_20260404_201103.md)
- [settings_sidebar_settings_page_alignment_20260404_203751.md](./achieved_tasks/settings_sidebar_settings_page_alignment_20260404_203751.md)
- [role_member_and_permission_console_refactor_20260404_204655.md](./achieved_tasks/role_member_and_permission_console_refactor_20260404_204655.md)
- [member_role_assignment_support_20260404_215117.md](./achieved_tasks/member_role_assignment_support_20260404_215117.md)
- [settings_console_header_and_role_member_fix_20260404_220146.md](./achieved_tasks/settings_console_header_and_role_member_fix_20260404_220146.md)
- [multi_role_user_edit_and_settings_menu_refinement_20260404_221444.md](./achieved_tasks/multi_role_user_edit_and_settings_menu_refinement_20260404_221444.md)
- [user_delete_entry_and_secondary_button_refinement_20260404_233825.md](./achieved_tasks/user_delete_entry_and_secondary_button_refinement_20260404_233825.md)
- [healthcheck_base_path_alignment_20260404_234931.md](./achieved_tasks/healthcheck_base_path_alignment_20260404_234931.md)
- [self_proxy_base_path_canonicalization_20260405_001044.md](./achieved_tasks/self_proxy_base_path_canonicalization_20260405_001044.md)
- [dagent_proxy_port_conflict_resolution_20260405_060205.md](./achieved_tasks/dagent_proxy_port_conflict_resolution_20260405_060205.md)
- [workspace_action_bar_unification_20260405_061815.md](./achieved_tasks/workspace_action_bar_unification_20260405_061815.md)
- [secondary_button_contrast_fix_20260405_063054.md](./achieved_tasks/secondary_button_contrast_fix_20260405_063054.md)
- [system_service_proxy_configuration_20260405_064751.md](./achieved_tasks/system_service_proxy_configuration_20260405_064751.md)
- [system_proxy_visibility_and_button_contrast_20260405_072308.md](./achieved_tasks/system_proxy_visibility_and_button_contrast_20260405_072308.md)
- [mobile_terminal_height_20260405_082453.md](./achieved_tasks/mobile_terminal_height_20260405_082453.md)
- [workspace_ui_and_terminal_external_url_20260405_171950.md](./achieved_tasks/workspace_ui_and_terminal_external_url_20260405_171950.md)
- [role_permission_matrix_and_secondary_style_20260405_181101.md](./achieved_tasks/role_permission_matrix_and_secondary_style_20260405_181101.md)
- [permission_role_search_and_role_terminal_acl_20260405_184600.md](./achieved_tasks/permission_role_search_and_role_terminal_acl_20260405_184600.md)
- [sqlite_to_postgres_migration_and_prd_publish_20260408_112859.md](./achieved_tasks/sqlite_to_postgres_migration_and_prd_publish_20260408_112859.md)

### 8.3 当前阶段进度

- `TASK-002` 到 `TASK-007` 已完成并归档，MVP 主链路已经具备可运行基线
- `TASK-012` 与 `TASK-013` 已补齐工作台文件模式、多行启动命令、右键文件操作和条件式编辑器侧车能力
- `TASK-014` 已在当前 macOS 宿主机装好并接通 `code-server`，并继续收敛文件模式到“工作目录根内操作”的交互
- `TASK-015` 已补齐系统配置、多用户与权限配置、工作目录沙箱，以及同端口免二次密码的 `code-server` 代理；终端模式现已收敛为纯终端视图
- `TASK-016` 已完成工作台视觉收口、品牌 Logo、全屏系统配置中心与工作目录边界修复；`cd ..` 超出根目录时会被立即拒绝并回到工作目录根
- `TASK-017` 已补齐终端级共享 ACL、终端删除关联授权清理，以及受限 shell 的方向键历史绑定
- `TASK-018` 已补齐 `/remote/` 基础路径、首次改密、用户管理限制、工作目录自动创建、Codex 推荐命令模板和四平台发布脚本
- `TASK-019` 已补齐终端上下键回调与 Tab 补全硬化；浏览器侧方向键不再回显 `^[[A`，zsh 沙箱环境显式加载 `complist` 并绑定补全键位
- `TASK-020` 已补齐终端运行模式环境判定、旧会话重开提示，以及紧凑终端列表的搜索、拖拽排序、状态灯和右键操作
- `TASK-021` 已补齐终端名称唯一性治理、系统配置中的用户目录/审计日志页重构，以及终端方向键和光标移动的原生输入链路收口
- `TASK-022` 已补齐固定开发工具兼容终端环境、会话前置排序、分页用户目录弹窗管理、权限搜索与一键授权，以及 `favicon` 和系统配置导航收口
- `TASK-023` 已沉淀 `small-project-delivery` 的复盘建议与类似项目开发建议，供后续方法论收口和新项目开局复用
- `TASK-024` 已修复终端模式切到文件模式时的会话工作目录对齐，文件模式现在会默认回到当前对应会话的工作目录根
- `TASK-025` 已补齐终端快捷上传下载、顶部 VS Code 打开当前目录、会话级开发代理，以及系统配置中心里的系统配置页与搜索式权限选人入口
- `TASK-026` 已修复工作台动作区能力刷新与终端快捷命令识别链路；顶部按钮现按当前会话即时刷新，`u` / `d <path>` 不再被终端控制序列污染
- `TASK-027` 已补齐角色模型、随机强密码新建用户、配置导出导入预览、全屏终端配置和 PRD 发布约定；系统配置现支持角色配置与环境迁移
- `TASK-028` 已把单会话单代理扩展为多服务代理配置，终端配置现支持添加多条代理路径与端口，顶部代理地址会按当前会话展示列表，并修复根路径代理入口复用登录态
- `TASK-029` 已修复 PRD 终端中文乱码：`launchd`、tmux 新会话和受控 shell 现统一显式注入 UTF-8 locale，即使宿主缺少 `LANG/LC_*` 也可正确处理中文
- `TASK-030` 已整理仓库内 `publish-production` skill，明确当前 mac 主机 `10002` + `launchd` 的 PRD 发布、验证与排障流程
- `TASK-031` 已按 Tailwind UI Catalyst 风格收口系统配置侧栏，系统配置中心左侧菜单现采用更轻量的分组导航、统一线性图标和更克制的选中态
- `TASK-032` 已继续按 Catalyst settings 页面收口系统配置菜单，侧栏现更接近应用内页导航列表，品牌区与菜单项密度进一步压缩
- `TASK-033` 已把系统配置中的用户、角色、权限三块重构为“用户管理 / 角色管理 / 权限管理”，并补齐角色成员编辑、按角色权限管理及系统配置内部按钮视觉收口
- `TASK-034` 已补齐 `member` 角色在角色管理中的加人能力，编辑成员角色时现可把其他角色用户加入成员角色，同时保持 `admin` 不可修改和成员角色不出现无归属移出
- `TASK-035` 已删除系统配置主内容区顶部重复页头，并把“返回工作台”收口到侧栏底部；角色编辑中的 `member` 候选区现只展示可追加的其他角色用户，保存时也会正确同步成员变更
- `TASK-036` 已把用户模型扩展为多角色归属，除 `admin` 用户外其他用户都可编辑且支持多选角色；角色管理中的成员列表现可直接为当前角色添加或移除用户；系统配置左侧菜单未选中态背景也已调浅并更贴近侧栏底色
- `TASK-037` 已把权限管理重构为“菜单权限 / 工作台权限 / 工作台内终端会话权限”三层结构；上半区按角色配置菜单与工作台全局权限，下半区按用户展示终端会话列表并维护逐会话 ACL；系统配置左侧菜单配色也已重新设计
- `TASK-038` 已在用户管理列表补齐直接删除入口，非 `admin` 用户可直接从列表删除；`button.secondary` 也已收口为更轻的透明白底样式
- `TASK-039` 已把健康检查接口收口到工作台基础路径下；默认部署现使用 `/remote/healthz` 和 `/remote/readyz`
- `TASK-040` 已补齐自指代理前缀与工作台基础路径的 canonical 收口；当 `/dagent` 这类代理前缀误指向当前服务自身端口时，`/dagent/remote/...` 会回收为 `/remote/...`
- `TASK-041` 已修复 `dagent` Web 与 `remote` PRD 同占 `10002` 的冲突；`dagent` Web 迁到独立端口后，`/dagent` 和 `/dagent-apis` 代理也已改指真实端口
- `TASK-042` 已统一工作台顶栏动作区的胶囊按钮风格，并把顶部代理地址收口为当前会话的单个主入口
- `TASK-043` 已修复浅色面板中的次级按钮对比度问题，避免 `清空` 等按钮出现浅底白字
- `TASK-044` 已把开发服务代理迁到系统配置层，终端配置弹窗不再维护服务代理；系统代理现支持多条“路径 -> 完整目标 URL”映射并兼容历史代理迁移
- `TASK-045` 已把系统代理配置抬升为系统配置页中的独立区块，并继续收口浅灰底按钮的可读性；“返回工作台”现使用带图标的高对比按钮
- `TASK-046` 已提升移动端终端主舞台高度，窄屏下终端区域不再被顶部导航挤压得过矮
- `TASK-047` 已补齐终端会话级“外网服务地址”配置与顶部快捷入口；系统配置页“返回工作台”现收口为纯图标按钮，`button.secondary` 也按新视觉基线更新
- `TASK-048` 已按新的角色矩阵重构权限管理页与服务端校验；`member` 默认仅开放终端会话、系统介绍和我的信息相关能力，系统配置/用户管理/角色管理/权限管理/审计日志默认关闭；“终端会话（全部终端）”现独立为一组角色级全局权限，`button.secondary` 也继续调浅到更轻的透明白底
- `TASK-049` 已把权限页角色切换改成“搜索 + 下拉选择”交互，移除系统配置内多余英文辅助标题；终端会话权限也已从按用户配置改为按角色配置，角色即使暂未绑定用户也可预先维护逐会话 ACL
- `TASK-050` 已压缩权限页终端会话权限卡片，并为当前激活的终端标签增加明显图标标识；上半区角色切换也已收口为单个可搜索输入
- `TASK-051` 已修复共享终端被旧全局 `terminal.restart` 检查误拦的问题；角色编辑中的成员列表现支持搜索添加，权限页上半区标题统一为“权限管理”，终端重开与结束也已合并为单个生命周期 ACL
- `TASK-052` 已把工作台中的“新建终端 / 文件模式 / VS Code 打开”等按钮改为无权限直接隐藏，并补齐会话列表、附着、文件模式和编辑器调用的服务端权限校验，避免越权访问
- `TASK-072` 已补齐生产 SQLite -> PostgreSQL 的迁移脚本、`rda` schema 隔离策略和 PRD 发布前置步骤；当前生产 SQLite 业务数据已完成一次迁移并完成正式发布验证
- 当前活动任务扩展为 `TASK-008` 到 `TASK-011`，覆盖跨平台验证、现状差距分析、验证矩阵整理和文档收口
- 当前活动任务新增 `TASK-071`，覆盖工作台 URL 恢复
- `TASK-008` 仍阻塞于 Linux / WSL 实机环境缺失，`TASK-009` 到 `TASK-011` 用于先完成分析与交付准备

## 9. MVP 汇总

第一版应至少满足以下高优先级需求：

- 登录后才能访问工作台和终端能力
- 支持创建、查看、重连和关闭多个终端会话
- 页面关闭后终端继续运行
- 页面刷新或断线后可恢复会话
- 支持 macOS、Linux 和 WSL
- 使用单机存储保存元数据和关键事件

## 10. 需求结论

本项目的核心需求不是“在网页里跑一个命令执行器”，而是“在受控访问前提下，把真实系统终端以可恢复、可并发、可管理的方式暴露到浏览器中”。因此需求重点始终围绕以下三点展开：

1. 终端会话独立存活。
2. 访问必须受鉴权保护。
3. 单机 MVP 要尽快形成闭环。
