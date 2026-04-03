# Remote Dev Assistant

一个部署在本机上的远程开发助手原型，支持：

- 浏览器登录后访问系统终端
- 多终端会话并发
- 页面关闭后终端继续运行
- 通过 `tmux` 持久化终端会话
- SQLite 保存用户、会话元数据和审计日志

## 当前实现

已完成：

- 服务基础骨架
- 登录鉴权与 Session Cookie
- 终端会话管理与 `tmux` 集成
- WebSocket 终端桥接
- 最小前端工作台
- 健康检查、结构化日志、SQLite 存储

当前阶段：

- 核心实现已完成，进入分析、验证与交付收口阶段

仍待完成：

- Linux / WSL 实机验证
- 验证矩阵与交付文档进一步收口
- 多用户、SSO、文件传输等后续能力

## 本地运行

前置要求：

- Node.js 22+
- `tmux`

安装依赖：

```bash
npm install
```

环境自检：

```bash
npm run doctor
```

启动服务：

```bash
npm start
```

部署到当前这台 mac 开发机并常驻运行：

```bash
npm run deploy:mac
```

卸载本机后台服务：

```bash
npm run undeploy:mac
```

开发模式：

```bash
npm run dev
```

测试：

```bash
npm test
```

## 默认登录

默认管理员账号来自启动配置：

- 用户名：`admin`
- 密码：`changeme123!`

建议在真实使用时通过环境变量覆盖：

- `RDA_ADMIN_USERNAME`
- `RDA_ADMIN_PASSWORD`

## 关键配置

- `RDA_PORT`
- `RDA_DEFAULT_SHELL`
- `RDA_DEFAULT_WORKDIR`
- `RDA_DATABASE_PATH`
- `RDA_TMUX_BINARY`
- `RDA_TMUX_SOCKET_PATH`
- `RDA_MAX_TERMINALS_PER_USER`

## 文档

- [需求文档](./docs/requirements.md)
- [架构文档](./docs/architecture.md)
- [macOS 部署说明](./docs/deployment-macos.md)
- [活动任务](./docs/tasks)
- [已归档任务](./docs/achieved_tasks)
