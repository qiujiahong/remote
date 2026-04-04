# 终端会话管理架构

来源总需求：

- [REQ-F-02](../architecture.md)
- [REQ-F-06](../architecture.md)
- [REQ-F-07](../architecture.md)
- [REQ-T-03](../architecture.md)
- [REQ-T-07](../architecture.md)
- [REQ-N-02](../architecture.md)

## 1. 子需求台账

| ID | 需求 | 状态 | 说明 |
| --- | --- | --- | --- |
| `SESS-001` | 用户可以创建新的终端会话 | 已设计（MVP） | 通过 Session API 创建 |
| `SESS-002` | 每个终端会话有唯一标识 | 已设计（MVP） | 使用 UUID |
| `SESS-003` | 用户可以查看已有终端会话列表 | 已设计（MVP） | 从数据库读取并做运行态校验 |
| `SESS-004` | 用户可以重新连接历史终端会话 | 已设计（MVP） | 基于 `tmux session` 重新附着 |
| `SESS-005` | 用户可以手动关闭指定终端会话 | 已设计（MVP） | 关闭动作必须显式触发 |
| `SESS-006` | 浏览器关闭、刷新、断线时终端保持运行 | 已设计（MVP） | 只销毁 bridge PTY |
| `SESS-007` | 终端生命周期与浏览器连接生命周期解耦 | 已设计（MVP） | `tmux session` 独立于 WS |
| `SESS-008` | 终端退出只能由手动关闭或 shell 自行结束 | 已设计（MVP） | 不因标签页关闭而杀进程 |
| `SESS-009` | 同一用户的终端显示名称保持唯一，旧重名记录在初始化时清理 | 已设计（MVP） | 创建/更新时做大小写不敏感唯一校验；历史重复名在数据库初始化时删除或改名 |
| `LIFE-001` | 允许手动关闭终端会话 | 已设计（MVP） | API 显式关闭 |
| `LIFE-002` | shell 正常退出时前端可感知会话已结束 | 已设计（MVP） | 后端监听 bridge 退出并同步状态 |
| `LIFE-003` | 区分“断开连接”和“进程已结束” | 已设计（MVP） | `DETACHED` 与 `EXITED` 分离 |
| `LIFE-004` | 支持闲置终端提醒 | 已设计（后续） | 依赖 last input/output 时间 |
| `LIFE-005` | 支持会话归档与清理策略 | 已设计（后续） | 增加 TTL 清理任务 |
| `ENV-001` | 在 macOS 上调用本机 shell | 已设计（MVP） | 使用系统 shell 路径 |
| `ENV-002` | 在 Linux 上调用本机 shell | 已设计（MVP） | 同上 |
| `ENV-003` | 在 WSL 上调用 Linux shell | 已设计（MVP） | 服务运行于 WSL 内 |
| `ENV-004` | 支持配置默认启动目录 | 已设计（MVP） | 创建会话时传入 `cwd` |
| `ENV-005` | 支持配置默认 shell | 已设计（MVP） | `zsh`、`bash` 等可配 |
| `ENV-006` | 支持多项目工作区快捷进入 | 已设计（后续） | 预置 workspace 列表 |
| `ENV-007` | 支持预置环境变量 | 已设计（后续） | 白名单方式注入 |
| `ENV-008` | 支持启动时自动执行初始化脚本 | 已设计（后续） | 启动 shell 命令模板 |
| `TERM-001` | 必须基于 PTY 机制实现真实终端交互 | 已设计（MVP） | bridge PTY + tmux |
| `TERM-002` | 必须支持浏览器连接与终端进程解耦 | 已设计（MVP） | `tmux` detach/attach |
| `TERM-003` | 必须支持会话重新附着 | 已设计（MVP） | attach bridge 重建 |
| `TERM-004` | 必须支持终端窗口大小同步 | 已设计（MVP） | resize 透传 |
| `RES-001` | 服务端必须追踪每个终端对应的进程或会话容器 | 已设计（MVP） | DB + tmux name map |
| `RES-002` | 必须处理僵尸进程、异常退出、服务重启恢复 | 已设计（MVP） | 启动 reconcile 任务 |
| `RES-003` | 必须限制单用户可创建的终端数量 | 已设计（MVP） | 默认上限可配置 |
| `RES-004` | 必须限制输出缓冲区和日志大小 | 已设计（MVP） | `tmux history-limit` + 日志滚动 |
| `REL-001` | 浏览器断线不影响后台进程执行 | 已设计（MVP） | 进程运行于 `tmux` 中 |
| `REL-002` | 多终端并发时单个终端异常不影响整体服务 | 已设计（MVP） | 会话级隔离 |

## 2. 核心职责

Session Manager 负责：

- 生成和维护终端会话 ID
- 创建和销毁底层 `tmux session`
- 管理附着连接和 bridge PTY
- 维护终端状态机
- 启动时做会话恢复和状态对账

## 3. 为什么选择 tmux

MVP 终端运行层建议统一基于 `tmux`，原因如下：

1. 原生支持 detach / attach。
2. 原生支持会话名称和持久运行。
3. 浏览器断开时，不需要自行实现复杂的后台 PTY 保活。
4. 服务重启后仍可重新发现原有 `tmux session`。

## 4. 会话映射模型

### 4.1 ID 设计

- 业务会话 ID：`session_id`，UUID
- `tmux session` 名称：`rda-<session_id>`
- 活动连接 ID：`connection_id`，UUID

### 4.2 元数据

每个终端会话建议保存：

- `session_id`
- `owner_user_id`
- `display_name`
- `status`
- `cwd`
- `shell`
- `platform`
- `created_at`
- `last_attached_at`
- `closed_at`
- `tmux_session_name`

会话名称约束：

- `display_name` 在同一 `owner_user_id` 维度内做大小写不敏感唯一约束
- 服务启动初始化时先清理历史重复名，再创建唯一索引

## 5. 会话状态机

```text
CREATING -> RUNNING -> DETACHED -> ATTACHING -> RUNNING
RUNNING -> CLOSING -> EXITED
RUNNING -> EXITED
ANY -> ERROR
```

状态说明：

- `CREATING`：正在创建底层 `tmux session`
- `RUNNING`：终端运行且可交互
- `DETACHED`：终端仍在跑，但当前没有前端连接
- `ATTACHING`：正在创建 bridge PTY 并附着
- `CLOSING`：手动关闭中
- `EXITED`：会话结束
- `ERROR`：不可恢复异常或待人工处理

## 6. 创建终端会话

### 6.1 输入参数

- `displayName`
- `cwd`
- `shell`
- `envOverrides`

### 6.2 创建过程

1. 校验用户权限和会话数量上限。
2. 生成 `session_id` 与 `tmux_session_name`。
3. 调用 `tmux new-session -d -s <name> -c <cwd> <shell>`。
4. 写入数据库状态为 `RUNNING`。
5. 返回会话信息给前端。

## 7. 附着与断开

### 7.1 附着

1. Session Manager 接收附着请求。
2. 启动 bridge PTY，命令为 `tmux attach-session -t <name>`。
3. Bridge PTY 的输入输出通过 WebSocket 转发。

### 7.2 断开

1. 浏览器主动关闭或网络异常断开。
2. 只销毁当前 bridge PTY。
3. 若无其他活动连接，则会话状态切换为 `DETACHED`。
4. `tmux session` 保持运行。

## 8. 手动关闭

### 8.1 关闭原则

- 终端只能显式关闭。
- 关闭标签页不等于关闭终端。
- 终端 shell 自己退出时，也视为会话结束。

### 8.2 关闭流程

1. 标记状态为 `CLOSING`。
2. 终止所有 bridge PTY。
3. 执行 `tmux kill-session -t <name>`。
4. 更新数据库为 `EXITED`。

## 9. 启动恢复与对账

服务启动时执行以下恢复逻辑：

1. 读取数据库中状态非 `EXITED` 的会话。
2. 查询 `tmux list-sessions`。
3. 按 `tmux_session_name` 做对账。
4. 若数据库有但 tmux 不存在，标记为 `EXITED` 或 `ERROR`。
5. 若 tmux 存在但数据库缺失，记录告警并决定是否纳管。

## 10. 资源控制

- 默认单用户最大会话数，例如 `10`
- 默认单会话 `tmux history-limit`
- bridge PTY 空闲超时
- 会话创建速率限制
- 异常 bridge 连接清理

## 11. 跨平台执行

- macOS：默认读取用户登录 shell
- Linux：使用系统安装 shell
- WSL：服务在 WSL 内运行，shell 视为 Linux shell
- Windows 文件访问通过 WSL 路径策略处理
