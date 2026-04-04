# 发布生产 Skill 整理

## 1. 基本信息

- 任务 ID：`TASK-030`
- 状态：`已完成`
- 优先级：中
- 创建时间：`2026-04-04 20:05:37`
- 更新时间：`2026-04-04 20:07:26`
- 完成时间：`2026-04-04 20:07:26`

## 2. 任务来源

- 关联需求：
  - `REQ-T-01`
- 关联架构：
  - `REQ-T-01`

## 3. 目标

- 为当前仓库补一个可复用的“发布生产” skill。
- 让后续“发布 PRD / 发布”有明确、可执行、可验证的标准流程。

## 4. 范围

### 包含

- 新增仓库内 `publish-production` skill
- 对齐当前仓库 PRD 发布约定、部署脚本和验证步骤
- 补齐任务归档和文档索引

### 不包含

- 发布脚本重构
- Linux / WSL 发布流程扩展

## 5. 交付物

- `skills/publish-production/` skill 目录
- 可触发的 `SKILL.md`
- 对应 `agents/openai.yaml`

## 6. 验收标准

- skill 明确说明当前仓库“发布生产”的语义、默认目标主机、端口和启动方式。
- skill 包含发布前检查、执行命令、发布后验证、失败时排查入口。
- 以后在仓库内提到“发布生产 / 发布 PRD / 发布”时，可以直接复用该 skill。

## 7. 依赖

- `AGENTS.md`
- `docs/deployment-macos.md`
- `package.json`
- `scripts/install_macos_service.sh`

## 8. 执行记录

- `2026-04-04 20:05:37` 创建任务，开始整理仓库内的发布生产 skill。
- `2026-04-04 20:06:00` 阅读 `AGENTS.md`、`docs/deployment-macos.md`、`package.json` 和部署脚本，确认当前仓库“发布生产”的语义固定为当前 mac 主机、`launchd`、端口 `10002`。
- `2026-04-04 20:06:30` 新增 `skills/publish-production/SKILL.md` 和 `skills/publish-production/agents/openai.yaml`，收口发布前检查、发布命令、发布后验证和排障入口。
- `2026-04-04 20:07:00` 尝试运行 `skill-creator` 自带 `quick_validate.py`，但当前环境缺少 `PyYAML`；改为手工校验 skill 目录结构、frontmatter 与 `openai.yaml` 内容。

## 9. 完成说明

- 已完成：新增 `publish-production` skill，覆盖“发布生产 / 发布 PRD / 发布 / 重新部署正式环境”等触发语义。
- 已完成：skill 已明确当前仓库的目标主机、默认 PRD 端口、`launchd` 启动方式、执行命令和标准验证步骤。
- 已完成：skill 已补齐发布失败时的日志路径与排障入口，避免每次重新回忆部署细节。
- 已完成：由于本机未安装 `PyYAML`，未运行自动化元数据校验脚本；但已人工检查 skill 文件结构和关键字段。
