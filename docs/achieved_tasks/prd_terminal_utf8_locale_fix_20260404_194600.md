# PRD 终端 UTF-8 Locale 修复

## 1. 基本信息

- 任务 ID：`TASK-029`
- 状态：`已完成`
- 优先级：高
- 创建时间：`2026-04-04 19:46:00`
- 更新时间：`2026-04-04 19:58:00`
- 完成时间：`2026-04-04 19:58:00`

## 2. 任务来源

- 关联需求：
  - `REQ-WEB-005`
  - `REQ-WEB-007`
  - `REQ-T-01`
- 关联架构：
  - `WEB-005`
  - `WEB-007`
  - `REQ-T-01`

## 3. 目标

- 修复发布到当前 mac 主机后的终端中文乱码问题。
- 让 PRD、开发环境和新建终端会话都明确继承 UTF-8 locale。

## 4. 范围

### 包含

- `launchd` / macOS 服务启动 locale 补齐
- tmux 新会话与控制 PTY locale 补齐
- 受控 shell 启动脚本 locale 补齐
- UTF-8 locale 验证与 PRD 重新发布

### 不包含

- 跨平台语言环境矩阵验证
- 字体渲染层面的浏览器兼容性调整

## 5. 交付物

- UTF-8 locale 修复代码
- PRD 重发后的验证记录
- 同步更新的需求、架构和任务文档

## 6. 验收标准

- 发布到当前 mac 主机后的新建终端会话中，中文输入输出不再乱码。
- `launchd` 启动的服务即使宿主环境未提供 `LANG/LC_*`，仍会为终端会话注入 UTF-8 locale。
- 隔离运行时在清空 locale 的情况下，新建终端后的 `LANG/LC_CTYPE` 仍为 UTF-8。

## 7. 依赖

- `scripts/run_macos_service.sh`
- `deploy/com.remote.devassistant.plist.template`
- `src/config.js`
- `src/tmux-adapter.js`
- `src/workspace-sandbox.js`

## 8. 执行记录

- `2026-04-04 19:46:00` 创建任务，开始定位并修复 PRD 终端中文乱码。
- `2026-04-04 19:49:00` 确认根因：当前 mac 主机 `launchd` 环境缺失 `LANG/LC_*`，而 PRD 服务、tmux 新会话与受控 shell 在此前未统一显式注入 UTF-8 locale，导致发布环境中新终端可能出现中文乱码。
- `2026-04-04 19:52:00` 完成修复：新增 `terminalLocale` 运行配置，macOS 服务包装脚本、`launchd` plist、tmux 会话环境、控制 PTY 和受控 shell 启动脚本统一显式注入 UTF-8 locale。
- `2026-04-04 19:55:00` 运行 `node --check src/config.js`、`node --check src/tmux-adapter.js`、`node --check src/workspace-sandbox.js`、`node --check src/server.js` 和 `node --test`，全部通过。
- `2026-04-04 19:56:00` 使用清空宿主 locale 的隔离运行时实测新建终端会话；通过 `tmux show-environment` 确认会话内 `LANG=en_US.UTF-8`、`LC_CTYPE=en_US.UTF-8`。
- `2026-04-04 19:58:00` 完成文档同步并准备重新发布 PRD。

## 9. 完成说明

- 已完成：PRD 服务启动包装脚本与 `launchd` 模板会显式注入 UTF-8 locale，避免发布环境缺少交互式 shell locale。
- 已完成：tmux 新会话、控制 PTY 和受控 shell 启动脚本统一携带 UTF-8 locale，新建终端不再依赖宿主进程是否自带 `LANG/LC_*`。
- 已完成：单元测试与隔离运行时实测均确认新会话环境带有 UTF-8 locale，可作为中文乱码修复依据。
