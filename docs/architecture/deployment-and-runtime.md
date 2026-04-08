# 部署与运行时架构

来源总需求：

- [REQ-T-01](../architecture.md)
- [REQ-T-08](../architecture.md)
- [REQ-N-04](../architecture.md)

## 1. 子需求台账

| ID | 需求 | 状态 | 说明 |
| --- | --- | --- | --- |
| `DEP-001` | 服务支持部署在 macOS 主机中 | 已设计（MVP） | 原生部署 |
| `DEP-002` | 服务支持部署在 Linux 主机中 | 已设计（MVP） | 原生部署 |
| `DEP-003` | 服务支持部署在 WSL 中 | 已设计（MVP） | Linux 方式部署在子系统内 |
| `DEP-004` | 推荐采用单机服务模式 | 已设计（MVP） | 前后端同机部署 |
| `DEP-005` | 支持本地启动脚本和后台守护运行 | 已设计（MVP） | 开发态与守护态并存 |
| `DEP-006` | Linux 兼容 `systemd` 或等价守护方式 | 已设计（MVP） | 建议提供 service 文件 |
| `XPLAT-001` | macOS 兼容默认 shell 和开发环境 | 已设计（MVP） | 自动检测 shell |
| `XPLAT-002` | Linux 兼容主流发行版权限模型和开发环境 | 已设计（MVP） | 注意用户权限与家目录 |
| `XPLAT-003` | WSL 兼容主流 Linux 发行版 shell 行为 | 已设计（MVP） | 以 Linux 行为为准 |
| `XPLAT-004` | 路径、默认目录、环境变量注入逻辑需区分 macOS、Linux、WSL | 已设计（MVP） | 平台适配层处理 |
| `XPLAT-005` | 如需访问 Windows 文件系统，要有 `/mnt/c/...` 路径策略 | 已设计（MVP） | WSL 专项说明 |
| `EXT-001` | 后续可扩展文件管理、任务面板、AI 助手、项目切换 | 已设计（后续） | 模块边界预留 |
| `EXT-002` | 架构上避免把终端逻辑和页面连接强耦合 | 已设计（MVP） | 终端运行态独立于 WebSocket |

## 2. 部署模式

### 2.1 MVP 部署

推荐采用单机单实例模式：

- 一个应用进程提供 HTTP API 和 WebSocket
- 一个本地 SQLite 文件存储元数据
- 一个本地 `tmux` server 托管终端会话

### 2.2 守护运行

- macOS：推荐 `launchd`
- Linux：推荐 `systemd`
- WSL：优先使用已启用的 `systemd`，否则使用后台守护脚本

## 3. 运行时依赖

### 3.1 必需依赖

- 运行时环境，例如 Node.js
- `tmux`
- SQLite

### 3.2 可选依赖

- 反向代理，用于 HTTPS
- 日志轮转工具
- 外部监控采集器
- 本地 Docker 与 PostgreSQL 容器，可用于后续数据库验证或迁移预演

## 4. 平台差异处理

### 4.1 macOS

- 默认 shell 可能是 `zsh`
- 推荐使用用户级 `launchd` 守护
- 终端默认目录一般是用户家目录或配置工作区

### 4.2 Linux

- 默认 shell 可能是 `bash` 或 `zsh`
- 推荐以当前登录用户身份运行，避免 root 常驻
- `systemd` 适合作为后台守护方式

### 4.3 WSL

- 服务进程运行在 WSL 内
- 浏览器可在 Windows 主机中访问 WSL 暴露的端口
- 访问 Windows 文件应显式使用 `/mnt/c/...`
- 若 WSL 未启用 `systemd`，需提供替代启动方式

## 5. 配置模型

建议使用配置文件加环境变量覆盖的方式。

项目根目录优先使用 `.env.prd` 与 `.env.dev` 两套环境文件；启动时按当前环境选择对应文件，并覆盖当前 shell 的同名变量。

关键配置项：

- `HOST`
- `PORT`
- `SESSION_COOKIE_NAME`
- `SESSION_TTL`
- `SQLITE_PATH`
- `TMUX_BINARY`
- `TMUX_SOCKET_PATH`
- `MAX_TERMINAL_SESSIONS_PER_USER`
- `DEFAULT_SHELL`
- `DEFAULT_WORKDIR`
- `POSTGRES_HOST`
- `POSTGRES_PORT`
- `POSTGRES_USER`
- `POSTGRES_PASSWORD`
- `POSTGRES_DB`
- `POSTGRES_SCHEMA`
- `POSTGRES_SOURCE_DB`
- `POSTGRES_VOLUME_PATH`

## 6. 扩展性设计

### 6.1 未来模块扩展

后续新增以下能力时，尽量不影响当前终端主链路：

- 文件浏览与上传下载
- 任务运行面板
- AI 对话助手
- 项目模板与工作区切换

### 6.2 模块边界

- 前端工作台通过 API 获取功能入口
- 终端能力由 Session Manager 统一暴露
- 文件、AI、任务模块未来作为新的业务子模块接入

## 7. 风险与约束

- `tmux` 是 MVP 关键依赖，安装与版本检查必须前置
- 当前 PRD 发布若需要把现网 SQLite 数据落到 PostgreSQL，必须先执行显式迁移脚本，并写入独立 schema，避免覆盖目标库 `public` 中已有数据
- WSL 网络暴露行为需要单独验证
- 公网暴露场景需引入 HTTPS、反代和更严格的安全控制
- 多用户协作会引入更复杂的权限模型
