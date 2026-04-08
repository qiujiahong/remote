# macOS 本机部署说明

## 1. 部署目标

将当前仓库部署为当前用户的 `launchd` 后台服务，开机登录后自动拉起。
仓库内默认的“发布 PRD”语义，即指部署到这台当前 mac 主机并刷新该 `launchd` 服务。

部署后访问地址：

- `http://127.0.0.1:10002/remote/`

## 2. 前置条件

- Node.js 22+
- `tmux`
- 当前仓库依赖已安装完成

建议先执行：

```bash
npm install
npm run doctor
npm run db:postgres:ensure
# 如需用当前 production 配置重建数据库，再执行：
# RDA_ENV_NAME=prd npm run db:postgres:init
# 发布 PRD 前，先把当前 SQLite 运行库迁移到 PostgreSQL：
# RDA_ENV_NAME=prd npm run db:postgres:migrate:sqlite
# 如需改走 compose 备用编排，再执行：
# npm run db:postgres:compose:up
```

## 3. 安装

```bash
RDA_ENV_NAME=prd npm run db:postgres:migrate:sqlite
npm run deploy:prd
```

安装脚本会：

- 把当前项目复制到 `~/.remote-dev-assistant/current`
- 把运行数据放到 `~/.remote-dev-assistant/runtime`
- 生成 `launchd` plist
- 复制到 `~/Library/LaunchAgents/com.remote.devassistant.plist`
- 通过 `launchctl` 注册并拉起服务
- 显式注入 UTF-8 locale，避免 `launchd` 默认缺少 `LANG/LC_*` 时导致新建终端中文乱码
- 如仓库根目录存在 `.env.prd` 与 `.env.dev`，会一并复制到发布目录
- `launchd` 生产服务默认以 `NODE_ENV=production` 和 `RDA_ENV_NAME=prd` 启动，因此会优先加载 `.env.prd`
- 若在发布前执行 `db:postgres:migrate:sqlite`，当前生产 SQLite 数据会被写入 `.env.prd` 指定的 PostgreSQL 库与 `POSTGRES_SCHEMA` 中；当前发布版运行时仍继续使用 SQLite

## 4. 验证

```bash
curl -sS http://127.0.0.1:10002/remote/healthz
curl -sS http://127.0.0.1:10002/remote/readyz
```

## 5. 卸载

```bash
npm run undeploy:mac
```

## 6. 日志

服务日志位于：

- `~/.remote-dev-assistant/runtime/logs/launchd.stdout.log`
- `~/.remote-dev-assistant/runtime/logs/launchd.stderr.log`
