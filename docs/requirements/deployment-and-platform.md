# 部署、平台与扩展性需求

父级需求：

- [REQ-T-01](../requirements.md)
- [REQ-T-08](../requirements.md)
- [REQ-N-04](../requirements.md)

## 1. 需求明细

| ID | 需求 | 状态 | 验收口径 |
| --- | --- | --- | --- |
| `REQ-DEP-001` | 系统必须支持部署在 macOS 主机中 | 已确认（MVP） | macOS 可直接安装并运行服务 |
| `REQ-DEP-002` | 系统必须支持部署在 Linux 主机中 | 已确认（MVP） | Linux 可直接安装并运行服务 |
| `REQ-DEP-003` | 系统必须支持部署在 Windows 的 WSL 中 | 已确认（MVP） | WSL 中可按 Linux 方式运行服务 |
| `REQ-DEP-004` | 系统应采用单机服务模式作为第一阶段默认部署形态 | 已确认（MVP） | 前后端和存储可在同一主机工作 |
| `REQ-DEP-005` | 系统必须支持本地启动脚本和后台守护运行方式 | 已确认（MVP） | 同时满足开发态和常驻运行需求 |
| `REQ-DEP-006` | Linux 环境下应兼容 `systemd` 或等价守护方式 | 已确认（MVP） | Linux 可使用标准守护方式运行 |
| `REQ-DEP-007` | 系统必须兼容 macOS 默认 shell 和常见开发环境 | 已确认（MVP） | macOS 下常见开发场景可用 |
| `REQ-DEP-008` | 系统必须兼容 Linux 主流发行版的 shell、权限模型和开发环境 | 已确认（MVP） | Linux 下具备稳定行为 |
| `REQ-DEP-009` | 系统必须兼容 WSL 中的 Linux shell 行为 | 已确认（MVP） | WSL 下终端行为与 Linux 一致 |
| `REQ-DEP-010` | 路径、默认目录、环境变量注入逻辑必须区分 macOS、Linux 和 WSL | 已确认（MVP） | 不同平台路径与环境处理正确 |
| `REQ-DEP-011` | 涉及 Windows 文件访问时必须定义 `/mnt/c/...` 路径策略 | 已确认（MVP） | WSL 场景下文件路径可预测 |
| `REQ-DEP-012` | 后续版本应可扩展文件管理、任务面板、AI 助手和项目切换能力 | 已确认（后续） | 架构不能阻碍后续能力接入 |
| `REQ-DEP-013` | 系统架构必须避免把终端运行逻辑和页面连接强耦合 | 已确认（MVP） | 后续扩展不需重做终端核心模型 |

## 2. 说明

- 这组需求重点是部署方式、平台适配和长期演进空间。
- 多机分布式部署不是当前阶段目标。
- 当前实现仍以本机单实例为主，但允许通过项目级 `.env.prd` 与 `.env.dev` 配置文件，以及本地 Docker 容器补充部署辅助能力；项目内声明的环境变量应优先于用户当前 shell 的同名变量。
- 当前 macOS PRD 发布前，应先按 `.env.prd` 执行一次 SQLite -> PostgreSQL 迁移，把现网 SQLite 业务数据写入 `POSTGRES_DB` 下的独立 `POSTGRES_SCHEMA`，避免覆盖目标库已有 `public` 业务表。
- PostgreSQL 辅助容器在本仓库内继续区分生产库 `remote` 与开发库 `remote_dev`，但每次启动与系统配置展示都只读取当前环境文件中的单个 `POSTGRES_DB`；开发库可通过显式初始化脚本从生产库复制结构与数据。
