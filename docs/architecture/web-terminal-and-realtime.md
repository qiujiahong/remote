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
| `WEB-005` | 支持键盘输入、粘贴、滚动和终端输出渲染 | 已设计（MVP） | 标准终端交互能力；输入桥接覆盖中文输入，方向键、Tab 与光标移动统一走 `xterm.js` 原生输入链路，由活动 shell 处理，避免方向键原样回显；服务端在 tmux 会话与 shell 启动阶段显式注入 UTF-8 locale，避免非交互宿主环境造成中文乱码 |
| `WEB-006` | 支持窗口尺寸变化后的终端 resize | 已设计（MVP） | 前端监听布局变化并上送列行数 |
| `WEB-007` | 支持中文和 ANSI 控制字符显示 | 已设计（MVP） | 依赖成熟终端组件能力 |
| `WEB-008` | 支持断线后重新连接终端会话 | 已设计（MVP） | 重新申请 attach token 再附着 |
| `WEB-009` | 会话恢复后可继续查看后续输出并继续输入 | 已设计（MVP） | `tmux` 保存终端历史和运行态 |
| `WEB-010` | 页面刷新不导致终端退出 | 已设计（MVP） | 只丢失前端连接，不销毁会话 |
| `WEB-011` | 支持自动重连状态提示 | 已设计（MVP） | 前端显示离线、重连中、已恢复 |
| `WEB-012` | 支持最近连接状态展示 | 已设计（后续） | 可在会话列表展示最近附着时间 |
| `WEB-013` | 支持终端会话命名 | 已设计（MVP） | 会话创建和配置弹窗支持编辑 `display_name`，并在列表与标签页中展示 |
| `WEB-014` | 支持排序与固定常用会话 | 已设计（后续） | 需要额外元数据和前端交互 |
| `WEB-015` | 支持复制终端输出 | 已设计（MVP） | 可直接使用终端组件能力 |
| `WEB-016` | 支持文件上传下载 | 已设计（MVP） | 工作台提供文件模式，并通过 HTTP 接口完成目录浏览、上传和下载 |
| `WEB-017` | 支持快捷命令面板 | 已设计（后续） | 以后作为增强 UI 能力 |
| `WEB-018` | 文件模式绑定当前终端工作目录并限制在其范围内 | 已设计（MVP） | 后端按终端 `cwd` 建立工作区根目录，禁止越界访问；从终端模式切到文件模式时，前端默认回到对应会话的工作目录根 |
| `WEB-019` | 终端模式不显示文件列表，文件浏览仅在文件模式中呈现 | 已设计（MVP） | 终端主视图只保留终端，切换到文件模式后显示完整文件列表 |
| `WEB-020` | 文件模式提供类 Finder 列表与右键动作 | 已设计（MVP） | 列表含 `.` / `..` 项，支持双击目录、右键下载、重命名、删除、上一级、刷新 |
| `WEB-021` | 启动后执行命令支持多行文本注入与推荐模板 | 已设计（MVP） | `tmux` 创建会话后逐行写入启动命令；终端配置使用全屏弹窗，启动命令字段同一行放置 `Codex 开发` / `清空` 等轻量模板标签 |
| `WEB-022` | 可选 `code-server` 编辑器侧车与会话生命周期绑定 | 已设计（MVP） | 每个终端会话可按需拉起独立编辑器实例，终端结束或编辑器关闭时回收 |
| `WEB-023` | `code-server` 通过当前服务的同端口代理暴露并复用工作台登录态 | 已设计（MVP） | 编辑器路径挂在 `/ide/{sessionId}/`，HTTP 与 WebSocket 都经服务代理，编辑器不再要求二次密码 |
| `WEB-024` | 终端运行时使用工作目录边界约束文件访问范围 | 已设计（MVP） | 通过受控 shell rc 和服务端工作区路径解析把终端文件访问限制在工作目录根内 |
| `WEB-025` | 工作台、API、WebSocket 与编辑器代理统一挂载到可配置基础路径 | 已设计（MVP） | 默认挂在 `/remote/`，服务端对根路径、基础路径和静态资源统一做重写与重定向 |
| `WEB-026` | 终端工作目录不存在时自动创建，并在失败时返回明确错误 | 已设计（MVP） | Session Manager 在创建/更新终端时先确保工作目录存在 |
| `WEB-027` | 会话列表支持搜索、拖拽排序、双击打开与右键上下文菜单 | 已设计（MVP） | 搜索和排序状态由前端本地持久化，已连接或已打开会话自动前置，配置/结束/删除走右键菜单，不再依赖内联按钮 |
| `WEB-028` | 终端会话统一采用开发工具兼容运行环境 | 已设计（MVP） | Session Manager 对外收口为固定兼容开发工具的运行模式，前端不再展示显式运行模式选项 |
| `WEB-029` | 顶部支持打开当前终端实时工作目录到 VS Code，并允许终端快捷上传下载 | 已设计（MVP） | 前端通过当前目录 API 获取活动终端的实时目录；`u` 触发当前目录上传，`d <path>` 触发当前目录文件/目录下载 |
| `WEB-030` | 系统配置支持多条开发服务代理配置 | 已设计（MVP） | 代理通过统一配置集合保存多条 `proxy_path` / `target_url`，并允许附带可空 `ownerSessionId` 标记归属终端；系统配置页可编辑全部代理，终端配置页只编辑当前终端归属的代理；服务端按最长路径匹配把根路径请求代理到对应开发服务，工作台顶部不再额外渲染系统代理链接容器 |
| `WEB-031` | 工作台动作区与终端快捷命令识别基于当前会话上下文，并过滤终端控制序列 | 已设计（MVP） | 前端在会话选择、打开、关闭与恢复时立即重算 `文件模式` / `VS Code 打开` 等能力入口；本地 `commandBuffer` 跟踪前先剥离 ANSI / OSC 控制序列，再识别 `u` 与 `d <path>` |
| `WEB-032` | 终端会话可配置外网服务地址快捷入口 | 已设计（MVP） | 会话元数据保存单个 `external_service_url`；前端终端工具栏按当前会话展示“外网服务”链接，不参与系统代理转发 |
| `WEB-033` | 工作台页面状态与系统配置菜单同步到 URL 尾缀，并在刷新时按 URL 恢复 | 已设计（MVP） | 前端维护轻量路由；服务端对 `/remote/*` 页面路由统一回落到工作台入口 HTML |
| `COMM-001` | 浏览器与服务端需要低延迟双向通信 | 已设计（MVP） | 使用 WebSocket |
| `COMM-002` | 终端输入输出流推荐使用 WebSocket | 已设计（MVP） | 控制面与数据面拆分 |
| `COMM-003` | 普通管理动作使用 HTTP API | 已设计（MVP） | 创建、列表、关闭、申请 token |
| `COMM-004` | 定义连接、重连、关闭、resize 协议 | 已设计（MVP） | 见下文消息协议 |
| `COMM-005` | 文件重命名、删除和编辑器开关通过 HTTP API 完成 | 已设计（MVP） | 文件浏览继续走 HTTP 控制面，编辑器作为附加控制面资源 |
| `FE-001` | 前端需要具备终端模拟能力 | 已设计（MVP） | 推荐 `xterm.js` |
| `FE-002` | 支持多终端切换和状态展示 | 已设计（MVP） | 会话列表 + 标签页 |
| `FE-003` | 支持登录态管理、重连提示和错误反馈 | 已设计（MVP） | 工作台全局状态容器 |
| `FE-004` | 兼容主流桌面浏览器 | 已设计（MVP） | Chrome、Edge、Safari、Firefox |
| `FE-005` | 终端会话列表支持折叠，文件浏览通过独立文件模式呈现 | 已设计（MVP） | 左侧列表可收起，终端模式不渲染文件列表，文件模式显示完整文件视图 |
| `FE-006` | 文件列表支持选择态和上下文菜单 | 已设计（MVP） | 文件行支持选中高亮、右键菜单和双击目录导航 |
| `AVL-001` | 页面刷新后可在短时间内恢复终端连接 | 已设计（MVP） | 快速拉取会话列表并重连 |
| `AVL-002` | 单个终端交互应低延迟 | 已设计（MVP） | 本地同机 WebSocket |

## 2. 前端工作台结构

推荐工作台拆分为以下视图模块：

- `LoginPage`
- `WorkspaceShell`
- `SessionSidebar`
- `TerminalTabs`
- `TerminalViewport`
- `WorkspaceModeSwitch`
- `FileBrowserPanel`
- `FileContextMenu`
- `SystemSettingsDialog`
- `ConnectionStatusBanner`
- `SessionCreateDialog`

MVP 推荐布局：

- 左侧：终端会话列表
- 顶部：已打开终端标签页
- 终端模式主区域：当前终端
- 文件模式主区域：类 Finder 的列表视图
- 右上：当前用户、登出按钮、连接状态
- 全屏终端配置弹窗：基础信息、多行启动命令、当前终端代理配置

会话列表交互约束：

- 会话列表采用紧凑卡片和状态灯展示运行状态，不再在列表内放置配置/结束/删除按钮。
- 单击仅选择会话，双击打开终端，右键打开上下文菜单。
- 搜索词和拖拽排序结果保存在浏览器本地工作区状态中。
- 已打开或已连接的会话在列表中优先显示，用户再次打开会刷新本地排序。
- 顶部工作台动作区基于当前工作台上下文会话即时刷新，不能只依赖 `loadSessions()` 后的全量刷新。
- 工作台页面状态应同步到浏览器地址栏；建议区分 `/login`、`/workspace`、`/workspace/terminal/{sessionId}`、`/workspace/files/{sessionId}`、`/settings/{tab}` 等尾缀，并在刷新时优先按 URL 恢复。
- 为保证这些可刷新 URL 尾缀不会破坏静态资源寻址，服务端返回工作台入口 HTML 时必须输出与 `basePath` 一致的绝对资源基准，例如注入 `<base href="/remote/">` 或等价的绝对静态资源地址。
- 顶部工作台动作区中的“新建终端 / 文件模式 / VS Code 打开”等按钮在无权限时直接隐藏；若只是没有当前会话上下文，或宿主未提供 `code-server` 等能力，则继续以禁用态保留。
- 顶部动作区按钮、模式切换和状态展示应使用统一的胶囊式视觉语言，只让当前激活模式保留明显高亮。
- 顶部已打开终端标签中的当前激活项应额外带有图标标识，避免仅依赖底色变化区分当前终端。
- 浅色内容面板里的次级按钮统一采用浅底深字；工作台左侧会话栏折叠按钮与系统配置页侧栏底部的“返回工作台”这类 icon-only 控件使用独立高对比样式，避免继承普通浅字按钮配色后出现白底白图标。
- 系统配置页中的系统代理配置使用独立设置区块呈现，并在空配置时保留一行空白编辑器与新增按钮；每行额外暴露可留空的归属终端选择，用于统一查看和编辑系统级代理与终端归属代理。
- 终端配置弹窗中的代理区与系统配置页共用同一套 `proxy_path + target_url` 规则，并提供“生成代理提示词并复制”按钮；提示词以前端首条代理目标的 origin 作为前端入口基准，为其余代理生成同源路径映射说明。
- 终端配置弹窗内部采用“头部 / 可伸缩内容区 / 底部动作区”三段式布局；基础信息区默认以双列表单呈现，启动命令和代理列表在内容过长时各自于区块内滚动，而不是让整张弹窗卡片发生失控溢出。
- 终端配置弹窗标题文案统一收口为“编辑终端”；系统配置页保存代理归属终端后，前端必须立即刷新会话数据源，确保对应终端弹窗回显最新归属代理，而不是继续展示保存前的旧 `serviceProxies` 快照。
- “编辑终端”入口在真正打开弹窗前，还必须再执行一次会话列表刷新并从最新 `state.sessions` 中取目标会话，避免用户停留工作台较久或跨页面操作后继续命中陈旧会话快照。
- 为避免 dev 环境继续命中旧 `index.html`、`app.js` 或 `app.css`，静态资源与 HTML 响应头统一返回 `Cache-Control: no-store` 等禁用缓存标记，确保代理配置和权限类前端改动能立即被浏览器读取。
- 终端主舞台中的工具栏可按会话渲染一个可选的“外网服务”链接；该链接来自会话配置中的完整 URL，前端仅负责展示和跳转。
- 窄屏移动端下，终端主舞台应通过独立的最小高度约束维持主要可视面积，不能完全依赖剩余流式高度。

## 3. 前后端通信分层

### 3.1 HTTP API

用于控制面动作：

- `POST /api/auth/login`
- `POST /api/auth/logout`
- `PATCH /api/auth/profile`
- `GET /api/me`
- `GET /api/sessions`
- `POST /api/sessions`
- `POST /api/sessions/{id}/attach-token`
- `POST /api/sessions/{id}/close`
- `GET /api/files`
- `POST /api/files/upload`
- `GET /api/files/download`
- `PATCH /api/files/rename`
- `DELETE /api/files`
- `GET /api/admin/users`
- `GET /api/admin/roles`
- `GET /api/admin/terminal-access?roleKey={key}`
- `GET /api/admin/audit-logs`
- `POST /api/admin/users`
- `POST /api/admin/roles`
- `PATCH /api/admin/users/{id}`
- `PATCH /api/admin/roles/{key}`
- `DELETE /api/admin/users/{id}`
- `DELETE /api/admin/roles/{key}`
- `PATCH /api/admin/users/{id}/permissions`
- `PATCH /api/admin/roles/{key}/permissions`
- `PATCH /api/admin/roles/{key}/terminal-access`
- `POST /api/admin/config-bundles/export`
- `POST /api/admin/config-bundles/import/analyze`
- `POST /api/admin/config-bundles/import/apply`
- `POST /api/editor/sessions/{id}/open`
- `POST /api/editor/sessions/{id}/close`
- `GET /api/sessions/{id}/current-directory`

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
- `access.permissions`
- `access.isOwner`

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
- 终端输入统一经 `xterm.js` 原生 `onData` 写入活动 PTY，不再为方向键、Tab 或光标移动维护独立消息类型，避免浏览器与 PTY 的特殊键序列分叉
- 会话列表搜索词、排序结果和已打开标签页通过本地工作区状态持久化，刷新后尽量恢复用户最近的操作上下文

## 8. 文件模式与编辑器侧车

### 8.1 文件模式安全边界

- 文件模式必须绑定当前终端会话 ID。
- 后端以终端 `cwd` 作为文件工作区根目录。
- 路径解析必须拒绝越过根目录的绝对路径、相对路径和符号链接逃逸。
- 工作区根目录本身不可删除，也不可重命名。
- 根目录内通过 `.` 表示当前目录，通过 `..` 表示上一级；到达根目录后 `..` 不再继续向上导航。
- 终端模式下输入 `u` / `d <path>` 时，前端先查询该终端的实时当前目录，再复用同一套上传下载接口处理文件传输。

### 8.2 `code-server` 侧车模型

- `code-server` 作为可选宿主能力，不强制纳入服务就绪检查。
- 每个终端会话最多绑定一个编辑器侧车实例；切换打开目标时允许重建实例。
- 编辑器侧车应使用独立运行目录和独立本地监听端口，对外只通过工作台同端口代理暴露。
- 编辑器访问沿用工作台登录态和权限校验，不再追加独立密码认证层。
- 终端结束、用户显式关闭编辑器或浏览器检测到编辑器窗口关闭后，都应回收侧车资源。
- 对外暴露时统一通过 `/ide/{sessionId}/` 反向代理，不直接把侧车裸端口返回给前端。
- 工作台顶部的 `VS Code 打开` 入口优先以当前终端实时目录作为打开目标；目录查询失败时回退到会话工作目录根。
- 前端 `commandBuffer` 只用于识别本地快捷命令，不直接等同于原始终端输入流；跟踪前需要剥离 `xterm` 设备探测与 ANSI / OSC 控制序列，避免把终端控制消息误判成用户命令。

### 8.3 开发代理模型

- 系统配置页可选保存多条服务代理配置，每条配置包含 `proxy_path` 与 `target_url`。
- `proxy_path` 挂在工作台服务根路径下，不与 `/remote/`、`/api/`、`/ws/`、`/ide/` 等系统保留路径冲突。
- 工作台基础路径启用后，健康检查也通过同一前缀暴露；默认部署使用 `/remote/healthz` 与 `/remote/readyz`。
- 服务端按请求路径做最长前缀匹配，把 HTTP / WebSocket 请求转发到 `target_url` 对应的目标地址，并把代理路径后的剩余子路径拼接到目标 URL 基础路径之后。
- 代理路径在系统级代理和终端归属代理之间全局唯一；若命中终端归属代理，服务端还需在转发前校验当前用户对该终端具备可见访问权，避免通过直接访问代理路径绕过终端 ACL。
- 前端仅在 `publicUrlPrefix` 非空时展示系统首个 `publicUrlPrefix + proxyPath` 入口，用于直接访问主开发服务。
- 系统配置页中的代理编辑区通过独立的 `service-proxy-list` 与摘要状态展示当前条数，帮助管理员快速确认是否已配置代理。
- 鉴权 Cookie 必须覆盖这些根路径代理入口，保证用户点击代理地址时仍能沿用当前工作台登录态。
- 会话级 `external_service_url` 只作为终端工具栏中的快捷链接元数据保存；它不触发任何反向代理、健康检查或目标服务发现逻辑。
- 若代理路径实际指向当前服务自身端口，服务端需把命中的 `/proxyPrefix/remote/...` 路径与对应 `Location` 头折叠回 `/remote/...`，确保工作台基础路径保持唯一 canonical 入口，不被代理前缀串改。
- 代理目标可指向独立本地端口，也可指向当前监听端口下的其他反向代理路径，例如 `http://localhost:10002/rules/`；但不得回指当前代理路径自身，以避免循环代理。

### 8.4 工作目录沙箱

- 终端创建时，以终端工作目录作为沙箱根目录。
- macOS 下通过 `sandbox-exec` 启动受约束 shell，工作目录外的文件访问会被拒绝。
- 当前实现对外固定为开发工具兼容终端环境，前端不再暴露 `runtimeMode` 选项；工作目录边界继续由受控 shell 与服务端路径校验共同保证。
- 沙箱 profile 会额外放行宿主机 PATH 中可执行文件及其安装根目录，保证 `codex` 等用户级工具可在受限 shell 中运行。
- 服务端在列出会话时检查运行中的沙箱 profile 版本，并回传 `sandboxVersion` / `requiresRestart`，用于识别旧会话和“配置已改但终端尚未重开”的存量环境。
- 文件模式和终端模式共享同一工作目录边界，避免“前端限制”和“终端实际能力”不一致。

## 9. 后续扩展点

- 终端分栏
- 会话分组与固定
- 会话排序跨设备同步
- 命令模板面板
- 文件预览与批量操作
- 终端共享只读模式
