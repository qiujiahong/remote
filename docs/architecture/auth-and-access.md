# 认证与访问控制架构

来源总需求：

- [REQ-F-01](../architecture.md)
- [REQ-T-05](../architecture.md)
- [REQ-N-03](../architecture.md)

## 1. 子需求台账

| ID | 需求 | 状态 | 说明 |
| --- | --- | --- | --- |
| `AUTH-001` | 提供登录页面，未登录不可访问终端页面 | 已设计（MVP） | 前端受保护路由统一跳转登录页 |
| `AUTH-002` | 支持基础账号密码登录 | 已设计（MVP） | 单用户 MVP 默认支持本地账号 |
| `AUTH-003` | 登录成功后建立受控会话 | 已设计（MVP） | 服务端 Session + Cookie |
| `AUTH-004` | 支持退出登录 | 已设计（MVP） | 显式销毁 Session |
| `AUTH-005` | 页面、HTTP API、WebSocket 都必须鉴权 | 已设计（MVP） | 三层入口统一鉴权 |
| `AUTH-006` | 支持单用户模式和多用户模式切换 | 已设计（后续） | 数据模型预留用户维度 |
| `AUTH-007` | 支持第三方认证，例如 GitHub 或企业 SSO | 已设计（后续） | 预留 OAuth/OIDC 接口 |
| `AUTH-008` | 支持登录超时和自动失效 | 已设计（MVP） | Session TTL + 空闲超时 |
| `AUTH-009` | 支持设备会话管理 | 已设计（后续） | 需增加设备表与会话查询页 |
| `AUTH-010` | 系统配置提供系统介绍、修改密码、用户配置和权限配置页面 | 已设计（MVP） | 工作台内置全屏系统配置中心，按页面拆分系统说明、账号与权限管理 |
| `AUTH-011` | 本地用户模型支持角色和权限快照 | 已设计（MVP） | `users` 表持久化角色和 `permissions_json` |
| `AUTH-012` | 终端共享访问使用终端级 ACL 模型 | 已设计（MVP） | `terminal_access_grants` 按用户、按终端保存终端与文件明细权限 |
| `SEC-001` | 登录鉴权必须覆盖页面访问和接口访问 | 已设计（MVP） | 页面与接口统一中间件 |
| `SEC-002` | 使用服务端 Session 或可刷新 Token 机制 | 已设计（MVP） | MVP 选择服务端 Session |
| `SEC-003` | Cookie 需具备安全属性、过期控制和鉴权中间件 | 已设计（MVP） | `HttpOnly`、`Secure`、`SameSite` |
| `SEC-004` | 局域网或公网开放时支持 HTTPS | 已设计（后续） | 本地开发可 HTTP，部署推荐 TLS |
| `SEC-005` | 防止未授权用户直接连接终端流 | 已设计（MVP） | Attach Token + Session 双校验 |
| `SEC-006` | 具备防暴力破解和限流能力 | 已设计（MVP） | 登录接口限流、失败计数 |
| `SEC-007` | 必须避免未授权访问本机终端 | 已设计（MVP） | 未鉴权用户无法获得 attach 权限 |
| `SEC-008` | 谨慎处理密码、Token、Cookie 和日志敏感信息 | 已设计（MVP） | 密码只存哈希，日志脱敏 |
| `SEC-009` | 终端、文件、编辑器代理和系统配置接口都执行细粒度权限校验 | 已设计（MVP） | 权限检查在服务端统一收口，前端只做能力显隐 |

## 2. 推荐鉴权模型

### 2.1 MVP 方案

- 认证方式：本地账号密码
- 会话方式：服务端 Session
- 浏览器凭证：安全 Cookie
- 终端连接凭证：一次性 `attach token`

推荐理由：

1. 单机单用户场景下实现简单。
2. 不需要前端自行管理长期 Token。
3. Cookie 适合保护浏览器同源页面。
4. `attach token` 可以把“登录态”和“终端会话连接权限”分开控制。

## 3. 认证流程

### 3.1 登录

1. 用户访问工作台。
2. 若无有效 Session，重定向到登录页。
3. 用户提交用户名和密码。
4. 服务端校验密码哈希。
5. 创建 `auth_session` 记录并写入 Cookie。

### 3.2 访问受保护页面

1. 浏览器请求工作台页面或受保护 API。
2. 中间件校验 Session Cookie。
3. 校验失败则返回 `401` 或跳转登录页。

### 3.3 建立终端连接

1. 浏览器先请求 `POST /api/sessions/{id}/attach-token`。
2. 服务端确认用户已登录且拥有该终端会话访问权。
3. 生成短时有效的一次性 `attach token`。
4. 浏览器使用该 Token 发起 WebSocket 连接。
5. 网关同时验证 Cookie 和 Token。

### 3.4 系统配置

1. 用户已登录后，可通过工作台的“系统配置”入口打开全屏配置中心。
2. 系统介绍页展示当前运行时能力、工作目录边界和编辑器代理说明。
3. 修改密码直接调用受保护的密码修改 API。
4. 管理员通过用户配置页创建或编辑本地用户。
5. 权限配置页按终端、文件和系统管理三类权限保存全局权限快照。
6. 对共享终端，权限配置页额外按终端保存终端与文件明细 ACL。

## 4. 会话模型

### 4.1 Session 建议字段

- `id`
- `user_id`
- `session_token_hash`
- `created_at`
- `last_seen_at`
- `expires_at`
- `ip_address`
- `user_agent`
- `revoked_at`

### 4.2 Cookie 建议

- `HttpOnly`: 开启
- `SameSite`: `Lax`
- `Secure`: 在 HTTPS 下开启
- `Path`: `/`
- `Max-Age`: 与服务端 Session TTL 一致

## 5. 安全边界

### 5.1 页面边界

- 未登录用户无法打开工作台。
- 前端路由只负责体验层跳转，真实权限判断必须在服务端。

### 5.2 API 边界

- 所有 `/api/*` 默认需要登录态。
- 仅 `login`、`logout`、`healthz` 等少数接口允许匿名。
- 终端、文件、编辑器和系统配置接口在登录校验之后继续执行细粒度权限校验。
- 共享终端访问需同时满足“用户全局权限”和“终端级 ACL”两个条件。

### 5.3 WebSocket 边界

- 不能只依赖浏览器 Cookie 建连。
- 必须要求前端先经授权 API 申请 `attach token`。
- `attach token` 需与用户 ID、终端会话 ID、过期时间绑定。

## 6. 密码与凭证处理

- 密码只保存哈希值，推荐 `bcrypt` 或 `argon2id`。
- 不在日志中打印明文密码、Session Token、Attach Token。
- Attach Token 建议短时有效，例如 30 到 60 秒。
- Session 失效、登出、密码变更后，应使旧 Session 作废。

## 7. 限流与防护

- 登录接口按 IP 和用户名维度限流。
- 连续失败达到阈值后，短时间锁定尝试。
- WebSocket 连接建立速率应有限制，防止滥用。
- 状态变更类接口建议加 CSRF 防护。

## 8. 后续扩展

### 8.1 多用户模式

- `terminal_session` 记录绑定 `owner_user_id`
- `terminal_access_grants` 记录共享用户对指定终端的终端与文件明细权限
- 查询、attach、文件模式、编辑器代理、关闭和删除都要同时做 owner / ACL 校验
- 终端删除时需同步清理关联 `attach_token` 与 `terminal_access_grants`
- 当前本地多用户实现为“用户全局权限快照 + 终端级 ACL”双层模型

### 8.2 第三方认证

- 统一通过 `identity_provider` 抽象接入
- 外部账号映射到本地 `user` 记录
- 保留本地管理员账号作为兜底入口
