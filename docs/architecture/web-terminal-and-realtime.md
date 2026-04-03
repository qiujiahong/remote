# Web 终端与实时通信架构

来源总需求：

- [REQ-F-03](../architecture.md)
- [REQ-F-04](../architecture.md)
- [REQ-F-05](../architecture.md)
- [REQ-T-04](../architecture.md)
- [REQ-T-09](../architecture.md)
- [REQ-N-01](../architecture.md)

## 1. 子需求台账

| ID | 需求 | 状态 | 说明 |
| --- | --- | --- | --- |
| `WEB-001` | 支持同一用户同时创建多个终端会话 | 已设计（MVP） | 工作台允许并发管理多个会话 |
| `WEB-002` | 多个终端会话相互独立，输入输出不串流 | 已设计（MVP） | 每个会话独立 WebSocket 与桥接 PTY |
| `WEB-003` | 前端支持标签页、分栏或列表切换多个终端 | 已设计（MVP） | MVP 采用左侧列表 + 顶部标签页 |
| `WEB-004` | 浏览器显示可交互终端界面 | 已设计（MVP） | 推荐基于 `xterm.js` |
| `WEB-005` | 支持键盘输入、粘贴、滚动和终端输出渲染 | 已设计（MVP） | 标准终端交互能力 |
| `WEB-006` | 支持窗口尺寸变化后的终端 resize | 已设计（MVP） | 前端监听布局变化并上送列行数 |
| `WEB-007` | 支持中文和 ANSI 控制字符显示 | 已设计（MVP） | 依赖成熟终端组件能力 |
| `WEB-008` | 支持断线后重新连接终端会话 | 已设计（MVP） | 重新申请 attach token 再附着 |
| `WEB-009` | 会话恢复后可继续查看后续输出并继续输入 | 已设计（MVP） | `tmux` 保存终端历史和运行态 |
| `WEB-010` | 页面刷新不导致终端退出 | 已设计（MVP） | 只丢失前端连接，不销毁会话 |
| `WEB-011` | 支持自动重连状态提示 | 已设计（MVP） | 前端显示离线、重连中、已恢复 |
| `WEB-012` | 支持最近连接状态展示 | 已设计（后续） | 可在会话列表展示最近附着时间 |
| `WEB-013` | 支持终端会话命名 | 已设计（后续） | 元数据字段预留 `display_name` |
| `WEB-014` | 支持排序与固定常用会话 | 已设计（后续） | 需要额外元数据和前端交互 |
| `WEB-015` | 支持复制终端输出 | 已设计（MVP） | 可直接使用终端组件能力 |
| `WEB-016` | 支持文件上传下载 | 已设计（MVP） | 工作台提供文件模式，并通过 HTTP 接口完成目录浏览、上传和下载 |
| `WEB-017` | 支持快捷命令面板 | 已设计（后续） | 以后作为增强 UI 能力 |
| `COMM-001` | 浏览器与服务端需要低延迟双向通信 | 已设计（MVP） | 使用 WebSocket |
| `COMM-002` | 终端输入输出流推荐使用 WebSocket | 已设计（MVP） | 控制面与数据面拆分 |
| `COMM-003` | 普通管理动作使用 HTTP API | 已设计（MVP） | 创建、列表、关闭、申请 token |
| `COMM-004` | 定义连接、重连、关闭、resize 协议 | 已设计（MVP） | 见下文消息协议 |
| `FE-001` | 前端需要具备终端模拟能力 | 已设计（MVP） | 推荐 `xterm.js` |
| `FE-002` | 支持多终端切换和状态展示 | 已设计（MVP） | 会话列表 + 标签页 |
| `FE-003` | 支持登录态管理、重连提示和错误反馈 | 已设计（MVP） | 工作台全局状态容器 |
| `FE-004` | 兼容主流桌面浏览器 | 已设计（MVP） | Chrome、Edge、Safari、Firefox |
| `AVL-001` | 页面刷新后可在短时间内恢复终端连接 | 已设计（MVP） | 快速拉取会话列表并重连 |
| `AVL-002` | 单个终端交互应低延迟 | 已设计（MVP） | 本地同机 WebSocket |

## 2. 前端工作台结构

推荐工作台拆分为以下视图模块：

- `LoginPage`
- `WorkspaceShell`
- `SessionSidebar`
- `TerminalTabs`
- `TerminalViewport`
- `FileBrowserPanel`
- `ConnectionStatusBanner`
- `SessionCreateDialog`

MVP 推荐布局：

- 左侧：终端会话列表
- 顶部：已打开终端标签页
- 主区域：当前终端
- 右上：当前用户、登出按钮、连接状态

## 3. 前后端通信分层

### 3.1 HTTP API

用于控制面动作：

- `POST /api/auth/login`
- `POST /api/auth/logout`
- `GET /api/me`
- `GET /api/sessions`
- `POST /api/sessions`
- `POST /api/sessions/{id}/attach-token`
- `POST /api/sessions/{id}/close`
- `GET /api/files`
- `POST /api/files/upload`
- `GET /api/files/download`

### 3.2 WebSocket

用于终端实时数据面：

- 浏览器输入
- 终端输出
- resize
- 心跳
- 状态变更推送

## 4. WebSocket 消息协议

### 4.1 客户端到服务端

```json
{ "type": "attach.init", "sessionId": "uuid", "attachToken": "token" }
{ "type": "terminal.input", "data": "ls -la\r" }
{ "type": "terminal.resize", "cols": 120, "rows": 36 }
{ "type": "client.ping" }
```

### 4.2 服务端到客户端

```json
{ "type": "attach.ready", "sessionId": "uuid", "state": "RUNNING" }
{ "type": "terminal.output", "data": "..." }
{ "type": "session.state", "state": "DETACHED" }
{ "type": "session.exit", "exitCode": 0 }
{ "type": "error", "code": "ATTACH_TOKEN_EXPIRED", "message": "token expired" }
{ "type": "server.pong" }
```

## 5. 多终端管理模型

### 5.1 会话列表

每条记录建议包含：

- `sessionId`
- `displayName`
- `status`
- `createdAt`
- `lastAttachedAt`
- `workingDirectory`
- `shell`

### 5.2 标签页行为

- 打开终端时自动激活新标签页。
- 用户切换标签页时，旧终端可保持连接或进入后台挂起渲染。
- 关闭标签页只关闭前端视图，不关闭终端会话。
- 真正关闭终端必须单独点击“结束会话”。

## 6. 断线重连策略

### 6.1 页面级行为

- 页面刷新后重新请求 `GET /api/sessions`。
- 恢复最近打开的终端标签页。
- 对每个标签页重新申请 `attach token`。

### 6.2 网络异常行为

- 检测 WebSocket 断开后进入 `reconnecting` 状态。
- 使用指数退避发起重连。
- 达到重试上限后切换为 `disconnected`，由用户手动恢复。

### 6.3 终端状态展示

前端建议使用以下连接状态：

- `connected`
- `reconnecting`
- `disconnected`
- `exited`
- `error`

## 7. 前端技术建议

- 终端组件：`xterm.js`
- 尺寸自适应：`xterm-addon-fit`
- 状态管理：轻量全局 store 即可
- 网络层：HTTP Client + WebSocket 封装
- 终端输入输出按会话 ID 做隔离

## 8. 后续扩展点

- 终端分栏
- 会话固定与排序
- 会话快速搜索
- 命令模板面板
- 文件预览与批量操作
- 终端共享只读模式
