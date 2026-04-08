# dev 静态资源禁用缓存

## 1. 基本信息

- 任务 ID：`TASK-060`
- 状态：`已完成`
- 优先级：高
- 创建时间：`2026-04-06 09:30:44`
- 更新时间：`2026-04-06 09:33:31`
- 完成时间：`2026-04-06 09:33:31`

## 2. 任务来源

- 关联需求：
  - `REQ-WEB-038`
- 关联架构：
  - `WEB-030`

## 3. 目标

- 修复 dev 环境中浏览器长期缓存旧 `index.html` / `app.js` / `app.css` 导致界面与真实代理数据不一致的问题。

## 4. 范围

### 包含

- 服务端 HTML 与静态资源响应头调整
- dev 重启与验证
- 文档与任务归档

### 不包含

- 代理数据模型修改
- 前端功能逻辑重构

## 5. 交付物

- `src/http-utils.js`
- `docs/requirements/web-terminal-and-realtime.md`
- `docs/architecture/web-terminal-and-realtime.md`
- 任务归档文档

## 6. 验收标准

- `index.html` 与静态资源响应包含禁用缓存头，避免继续命中旧工作台资源。
- dev 重启后 `/remote/`、`/remote/healthz`、`/remote/readyz` 正常。

## 7. 依赖

- 当前 dev 服务 `127.0.0.1:3001`

## 8. 执行记录

- `2026-04-06 09:30:44` 创建任务，开始为 dev 工作台页面和静态资源增加禁用缓存头。
- `2026-04-06 09:33:31` 完成 HTML 与静态资源禁用缓存头调整，重启 dev 并验证响应头与健康检查。

## 9. 完成说明

- 已完成：工作台 HTML 与静态资源统一返回 `Cache-Control: no-store`、`Pragma: no-cache`、`Expires: 0`，避免浏览器继续展示旧页面资源。
