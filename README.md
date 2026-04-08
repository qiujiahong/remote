# Remote Dev Assistant

一个部署在本机上的远程开发助手原型，支持：

- 浏览器登录后访问系统终端
- 多终端会话并发
- 页面关闭后终端继续运行
- 通过 `tmux` 持久化终端会话
- 工作台默认挂载在 `/remote/`
- 终端模式只显示终端，文件浏览切换到独立文件模式
- 文件模式以工作目录为根目录，列表包含 `.` / `..`
- 终端模式支持 `u` 上传当前目录、`d <path>` 下载当前目录文件或目录
- 启动后执行命令支持多行文本
- 新建终端时工作目录不存在会自动创建
- 终端统一以开发工具兼容模式运行，工作目录边界继续由受控 shell 与服务端路径校验保证
- 同一用户的终端名称保持唯一，历史重名会话会在启动时自动清理
- 终端列表支持搜索、拖拽排序、双击打开与右键操作，已连接或已打开会话会自动前置
- 系统配置提供系统介绍、系统配置、我的信息、分页用户目录、角色配置、可搜索的权限配置和审计日志页
- 文件或目录可通过同端口代理直接打开到 `code-server`，无需二次输入编辑器密码
- 终端会话可配置多条开发服务代理，并在系统已配置对外 URL 前缀时通过当前服务统一暴露代理地址列表
- 发布到 macOS `launchd` 的服务会显式注入 UTF-8 locale，避免生产环境新建终端中文乱码
- 系统配置支持导出“基础配置 + 角色配置 + 选定终端会话”为 JSON，并在导入时先预览冲突再应用迁移
- SQLite 保存用户、会话元数据和审计日志

## 当前实现

已完成：

- 服务基础骨架
- 登录鉴权与 Session Cookie
- 终端会话管理与 `tmux` 集成
- WebSocket 终端桥接
- 最小前端工作台
- 文件模式、右键文件操作与工作目录安全边界
- 多行启动命令、全屏终端配置与启动命令轻量标签模板
- 系统配置、多用户、角色配置与权限配置
- 可搜索的用户目录与审计日志页
- 终端级共享 ACL 与按终端文件明细权限
- 条件式 `code-server` 编辑器侧车与同端口免二次密码代理
- 顶部 `VS Code 打开` 会优先打开当前终端实时工作目录；右上角会展示当前会话的代理访问地址
- `/remote/` 基础路径、登录后 URL 凭证清理、“我的信息”首登改密流程，以及默认随机密码新建用户
- 四个平台发布打包脚本：macOS Intel、macOS ARM、Linux x64、Linux ARM64
- 健康检查、结构化日志、SQLite 存储
- 受限 shell 的工作目录边界、方向键历史与 Tab 补全硬化
- 方向键、Tab 与光标移动统一走 `xterm.js` 原生输入链路，不再在浏览器中回显 `^[[A`、`^[[B`、`^[[D`
- 紧凑会话列表、分页用户目录、权限快捷授权和系统配置导航收口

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

项目级环境变量：

- `npm run dev` 默认加载仓库根目录 `.env.dev`
- `npm start` 与 `npm run deploy:prd` 默认加载仓库根目录 `.env.prd`
- 项目内环境文件会覆盖当前 shell 中同名环境变量
- 当前已预置 `POSTGRES_USER`、`POSTGRES_PASSWORD`、`POSTGRES_HOST`、`POSTGRES_PORT`、`POSTGRES_DB`、`POSTGRES_SOURCE_DB`、`POSTGRES_VOLUME_PATH`
- 当前已预置 `POSTGRES_SCHEMA`，默认将迁移后的应用数据写入 PostgreSQL 的 `rda` schema，避免与目标库已有 `public` 表冲突

环境自检：

```bash
npm run doctor
```

准备本地 PostgreSQL 容器：

```bash
npm run db:postgres:ensure
```

按当前配置文件中的源库初始化当前环境数据库：

```bash
npm run db:postgres:init
```

将当前 SQLite 运行库迁移到当前环境对应的 PostgreSQL：

```bash
RDA_ENV_NAME=prd npm run db:postgres:migrate:sqlite
```

如需走 `docker-compose.yml` 备用编排：

```bash
npm run db:postgres:compose:up
```

说明：

- 脚本会优先复用现有名为 `postgres` 的容器
- 容器不存在时按仓库内 `docker run` 参数创建
- `npm run db:postgres:ensure` 会检查并创建当前环境文件中声明的 `POSTGRES_DB`
- `npm run db:postgres:init` 会从 `POSTGRES_SOURCE_DB` 重建并初始化当前环境文件中的 `POSTGRES_DB`
- `npm run db:postgres:migrate:sqlite` 会把当前环境指定的 SQLite 运行库迁移到 PostgreSQL 的 `POSTGRES_SCHEMA` 中，默认是 `rda`
- `npm run db:postgres:compose:up` 会先加载当前环境文件，再执行 `docker compose up -d`
- 当前运行时主存储仍是 SQLite；PostgreSQL 迁移用于生产数据备份、校验和后续切换准备，不会改变当前服务的 SQLite 读写链路

启动服务：

```bash
npm start
```

默认访问地址：

```text
http://127.0.0.1:3000/remote/
```

部署到当前这台 mac 开发机并常驻运行：

```bash
RDA_ENV_NAME=prd npm run db:postgres:migrate:sqlite
npm run deploy:prd
```

默认 PRD 发布约定：

- 发布到当前这台 mac 主机
- 服务端口 `10002`
- 注册 `launchd`，开机登录后自动拉起

卸载本机后台服务：

```bash
npm run undeploy:mac
```

开发模式：

```bash
npm run dev
```

默认读取 `.env.dev`，适合 `remote_dev` 等开发环境数据库配置。

测试：

```bash
npm test
```

发布打包：

```bash
npm run build:release
```

按平台单独打包：

```bash
npm run build:release:mac-intel
npm run build:release:mac-arm
npm run build:release:linux-x64
npm run build:release:linux-arm64
```

## 默认登录

默认管理员账号来自启动配置：

- 用户名：`admin`
- 密码：`changeme123!`

说明：

- 登录页不再把账号密码预填到 URL 查询参数
- 普通新用户首次登录后必须先在“我的信息”中修改密码
- 新增用户默认自动生成复杂随机密码，管理员创建后会立即看到初始密码
- 密码必须同时包含字母、数字和特殊符号，且不少于 8 位
- `codex` 等依赖宿主机能力的开发工具可直接在默认终端环境中运行，前端不再暴露运行模式切换

建议在真实使用时通过环境变量覆盖：

- `RDA_ADMIN_USERNAME`
- `RDA_ADMIN_PASSWORD`

## 关键配置

- `RDA_PORT`
- `RDA_DEFAULT_SHELL`
- `RDA_PUBLIC_URL_PREFIX`
- `RDA_SYSTEM_WORKDIR_ROOT`
- `RDA_DEFAULT_WORKDIR`
- `RDA_DATABASE_PATH`
- `RDA_TMUX_BINARY`
- `RDA_TMUX_SOCKET_PATH`
- `RDA_MAX_TERMINALS_PER_USER`
- `RDA_CODE_SERVER_BINARY`
- `RDA_CODE_SERVER_BIND_HOST`
- `RDA_CODE_SERVER_BASE_PORT`
- `RDA_CODE_SERVER_PUBLIC_HOST`
- `POSTGRES_HOST`
- `POSTGRES_PORT`
- `POSTGRES_USER`
- `POSTGRES_PASSWORD`
- `POSTGRES_DB`
- `POSTGRES_SCHEMA`
- `POSTGRES_SOURCE_DB`
- `POSTGRES_VOLUME_PATH`

## 文档

- [需求文档](./docs/requirements.md)
- [架构文档](./docs/architecture.md)
- [macOS 部署说明](./docs/deployment-macos.md)
- [活动任务](./docs/tasks)
- [已归档任务](./docs/achieved_tasks)
