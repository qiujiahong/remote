# AGENTS

## 1. 仓库目标

该仓库用于设计和实现一个远程开发助手：

- 部署于 macOS、Linux 或 Windows WSL
- 用户通过浏览器访问终端工作台
- 支持多终端会话、断线重连、登录鉴权
- 当前推荐架构基线为 `Web + API + WebSocket + Session Manager + tmux + SQLite`

## 2. 先读哪些文档

开始任何实现或分析前，优先阅读：

1. [docs/requirements.md](/Users/jgdt/Desktop/codes/remote/docs/requirements.md)
2. [docs/architecture.md](/Users/jgdt/Desktop/codes/remote/docs/architecture.md)
3. 与目标模块对应的 `docs/requirements/*.md`
4. 与目标模块对应的 `docs/architecture/*.md`

## 3. 文档与任务目录约定

- 需求总文档：`docs/requirements.md`
- 需求子文档：`docs/requirements/`
- 架构总文档：`docs/architecture.md`
- 架构子文档：`docs/architecture/`
- 活动任务：`docs/tasks/`
- 已归档任务：`docs/achieved_tasks/`

## 4. 任务文件规则

### 4.1 文件命名

任务文件使用以下格式：

- `docs/tasks/<slug>_YYYYMMDD_HHMMSS.md`
- `docs/achieved_tasks/<slug>_YYYYMMDD_HHMMSS.md`

### 4.2 任务状态

任务状态统一使用：

- `待开始`
- `进行中`
- `阻塞`
- `已完成`
- `已归档`

### 4.3 任务流程

1. 新任务先创建到 `docs/tasks/`
2. 任务推进过程中持续更新状态、执行记录和交付物
3. 任务完成后移动到 `docs/achieved_tasks/`
4. 任务完成时必须同步更新受影响的需求文档和架构文档
5. 任务文档可包含 `完成时间` 字段；未完成任务保持留空

## 5. 需求与架构状态规则

### 5.1 需求状态

- `已确认（MVP）`
- `已确认（后续）`
- `暂缓`

### 5.2 架构状态

- `已设计（MVP）`
- `已设计（后续）`
- `暂缓`

## 6. 实施约束

- 不要绕开需求文档直接编码
- 不要在未更新任务状态的情况下宣称任务完成
- 完成某模块时，同时更新：
  - 对应任务文档
  - 对应需求文档
  - 对应架构文档
- 如果某项工作仅完成设计未完成实现，不得把实现任务标记为 `已完成`

## 7. 当前阶段优先级

当前仓库已经完成 MVP 主链路的基础实现，现阶段优先推进以下工作：

1. 现状盘点与需求/架构差距分析
2. 验证矩阵整理与 Linux / WSL 补测计划
3. 部署、验证、交付文档收口
4. 在具备环境后完成跨平台实机验证并归档任务

MVP 已完成的基础实现主线包括：

1. 服务基础骨架与运行时初始化
2. 登录鉴权
3. 终端会话管理与 `tmux` 集成
4. WebSocket 实时终端网关
5. 前端工作台与多终端 UI
6. 存储、日志与健康检查
7. 工作台文件模式、右键文件操作与多行启动命令
8. 条件式 `code-server` 编辑器侧车集成与会话回收
9. `/remote/` 基础路径、首登改密、“我的信息”和发布打包脚本
10. 终端级 ACL、工作目录沙箱，以及上下键历史与 Tab 补全硬化
11. 统一的开发工具兼容终端环境、会话列表搜索/拖拽/右键交互，以及工作目录边界控制
12. 终端名称唯一性治理、系统配置中的分页用户目录/权限配置/审计日志页，以及方向键原生输入链路收口

## 8. 文档语言

- 默认使用中文
- ID、状态、路径、协议字段使用稳定英文或代码标识
- 修改文档时优先保持现有命名和结构一致
