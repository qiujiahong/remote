# 实时终端网关与协议实现

## 1. 基本信息

- 任务 ID：`TASK-005`
- 状态：`已归档`
- 优先级：`P0`
- 创建时间：`2026-04-03 07:14:12`
- 更新时间：`2026-04-03 07:43:00`
- 完成时间：`2026-04-03 07:43:00`

## 2. 任务来源

- 关联需求：`REQ-F-04`, `REQ-F-05`, `REQ-T-04`, `REQ-N-01`
- 关联架构：
  - [web-terminal-and-realtime.md](../architecture/web-terminal-and-realtime.md)

## 3. 目标

- 实现浏览器与终端桥接 PTY 之间的实时通信层，并固定 WebSocket 消息协议。

## 4. 范围

### 包含

- WebSocket 握手
- 附着初始化协议
- 输入输出转发
- resize 事件
- 心跳与断线重连配合
- 连接异常和错误码

### 不包含

- 前端 UI 细节
- 会话后端创建逻辑

## 5. 交付物

- [websocket-gateway.js](../../src/websocket-gateway.js)
- `attach.init` / `attach.ready`
- `terminal.input` / `terminal.output`
- `terminal.resize`

## 6. 验收标准

- 前端可通过协议附着指定终端
- 输入输出可低延迟双向传输
- resize 后终端可正确响应
- 断线时不影响底层终端存活

## 7. 依赖

- `TASK-003`
- `TASK-004`

## 8. 执行记录

- `2026-04-03 07:14:12` 创建任务
- `2026-04-03 07:35:28` 安装 `ws`
- `2026-04-03 07:36:40` 落地 WebSocket 网关
- `2026-04-03 07:39:49` 完成 attach token + WebSocket 输出回路验证
- `2026-04-03 07:42:10` 完成完整 attach / detach / close 生命周期回归

## 9. 完成说明

- 已完成 MVP 所需的实时通信主链路
- 协议当前以 JSON 消息结构为主，后续可再细化文档
