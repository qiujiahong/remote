# Remote Dev Assistant

一个部署在本机上的远程开发助手原型，支持：

- 浏览器登录后访问系统终端
- 多终端会话并发
- 页面关闭后终端继续运行
- 通过 `tmux` 持久化终端会话
- 终端模式只显示终端，文件浏览切换到独立文件模式
- 文件模式以工作目录为根目录，列表包含 `.` / `..`
- 启动后执行命令支持多行文本
- 文件或目录可通过同端口代理直接打开到 `code-server`，无需二次输入编辑器密码
- SQLite 保存用户、会话元数据和审计日志

## 当前实现

已完成：

- 服务基础骨架
- 登录鉴权与 Session Cookie
- 终端会话管理与 `tmux` 集成
- WebSocket 终端桥接
- 最小前端工作台
- 文件模式、右键文件操作与工作目录安全边界
- 多行启动命令与终端配置弹窗
- 系统配置、多用户与权限配置
- 终端级共享 ACL 与按终端文件明细权限
- 条件式 `code-server` 编辑器侧车与同端口免二次密码代理
- 健康检查、结构化日志、SQLite 存储
- 受限 shell 的工作目录边界与方向键历史支持

当前阶段：

- 核心实现已完成，进入分析、验证与交付收口阶段

仍待完成：

- Linux / WSL 实机验证
- 验证矩阵与交付文档进一步收口
- SSO、设备会话管理与更完整的编辑器/文件能力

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
- `RDA_CODE_SERVER_BINARY`
- `RDA_CODE_SERVER_BIND_HOST`
- `RDA_CODE_SERVER_BASE_PORT`
- `RDA_CODE_SERVER_PUBLIC_HOST`

## 文档

- [需求文档](./docs/requirements.md)
- [架构文档](./docs/architecture.md)
- [macOS 部署说明](./docs/deployment-macos.md)
- [活动任务](./docs/tasks)
- [已归档任务](./docs/achieved_tasks)
