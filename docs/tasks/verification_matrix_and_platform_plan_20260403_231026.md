# 验证矩阵与跨平台补测计划

## 1. 基本信息

- 任务 ID：`TASK-010`
- 状态：`待开始`
- 优先级：`P0`
- 创建时间：`2026-04-03 23:10:26`
- 更新时间：`2026-04-03 23:10:26`

## 2. 任务来源

- 关联需求：`REQ-T-01`, `REQ-T-08`, `REQ-T-10`, `REQ-N-01`, `REQ-N-02`
- 关联架构：
  - [deployment-and-runtime.md](../architecture/deployment-and-runtime.md)
  - [web-terminal-and-realtime.md](../architecture/web-terminal-and-realtime.md)
  - [storage-and-observability.md](../architecture/storage-and-observability.md)

## 3. 目标

- 整理 macOS、Linux、WSL 的最小验证矩阵、关键检查项、证据采集方式和阻塞条件，为 `TASK-008` 的后续实机补测提供入口。

## 4. 范围

### 包含

- 平台与运行时版本矩阵
- 登录、建会话、attach、detach、reconnect、close、health、doctor 等关键检查项
- 已有脚本和部署文档的适用范围说明
- 实机补测所需证据、阻塞项和前置条件

### 不包含

- Linux / WSL 实机执行
- 回归缺陷修复
- 长周期自动化测试平台建设

## 5. 交付物

- 跨平台验证矩阵
- 补测检查清单
- 阻塞项与依赖说明

## 6. 验收标准

- 每个平台都有明确的启动、验证和证据采集项
- `TASK-008` 的阻塞条件和解除条件被写清楚
- 关键主链路检查项与需求 ID 建立映射

## 7. 依赖

- `TASK-008`
- `TASK-009`

## 8. 执行记录

- `2026-04-03 23:10:26` 创建任务

## 9. 完成说明

- 未完成时留空
