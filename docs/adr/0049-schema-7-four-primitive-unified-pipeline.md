# ADR-0049：Schema 7 四原语统一 QA 闭环与自包含安装器（v1.0.0）

- **状态**：已采纳（2026-12-25）
- **取代**：Schema 4 三检查器证据链（`ADR-0033` / `0035` / `0040` / `0042` / `0043` / `0044` 中关于 `qa-plan.md` 台账、`qa-check` / `qa-run` / `review-package` 三命令与 ≤2 轮自动复审的具体实现约定）及前置初始化要求；历史 ADR 作为演进档案保留原貌。
- **来源**：上游研发主仓 Schema 5（ADR-0075）→ Schema 6（ADR-0077）→ Schema 7（ADR-0081 / ADR-0089）以及后续三态退出码与构建互斥实战演进。

## 背景

Schema 4 依赖 `qa-plan.md` 逐行对账台账、`qa-check` / `qa-run` / `review-package` 三个独立检查器以及多轮复审，真实运行中暴露出散文计划维护成本高、对账表机械填充、文本关键字探针易绕过与误报散文、跨包依赖篡改难感知、中途微复核空转、部分人工签章退出码与普通 `ship` 不一致以及并发交付构建互相清理产物等问题。同时前置 `/setup-matt-pocock-skills` 抬高了新项目接入成本。

## 决策

1. **四原语单入口引擎**：统一收敛为 `tooling/scripts/qa/cli.mjs` 的 `init` / `check` / `review` / `ship` 四个正交原语；核心代码严格限定为 4 个 `.mjs` 模块（`cli.mjs`、`core-git.mjs`、`falsify.mjs`、`review-once.mjs`），满足 `LOC ≤ 2,000`、TS AST 正则 `< 50`、模块依赖无环、零宿主私货（不出现具体宿主业务目录、包管理器名或构建产物目录硬编码）。
2. **核心零私货 + 项目插件**：包管理器、检查命令、单包变异作用域、runner、目录 AST 规则、隔离构建环境变量与构建前后钩子（如快照恢复）全部经项目插件 `tooling/scripts/qa-rules.mjs` 注入；工作区包名到目录的映射通过可选插件钩子 `readWorkspacePackageMap(root)` 提供。核心模块只保留通用调度与契约。
3. **废除散文对账与中途微复核**：不生成 `qa-plan.md` 与 `reconciliation.md`，不设注释锚点；全量独立审查严格封顶 1 轮，审查包无损折叠（`keep=1`），以一次性 `nonce` + 磁盘双守卫封存 `review.json`，严禁重封。
4. **双树 OID 与结构化证伪**：`codeTreeOid` 锚定审查范围，`runtimeDepsOid` 闭合跨包依赖与测试传递依赖；浏览器探针必须输出 `QA_PROBE` JSON，且 `browser-probe` 类修复核验强制满足声明式 `probeContract`；单文件 100% 变更行被 `qa-mutate-ignore` 豁免时强制升级人工终审。
5. **三态交付与统一退出码**：
   - `ship` 与 `ship --accept-human` 退出码统一为 `READY → 0`、`NEEDS_HUMAN_DECISION → 2`、`BLOCKED → 1`；
   - `ship` 交付命令中，非构建命令全并发；构建/类型检查命令仅在解析出的目录互斥 key 冲突时串行（支持 `--filter`、 `--dir|-C|--cwd`、`cd` 归一化），未指定子目录或未解析 `--filter` 保守归入 `['@all']` 与全部目录互斥。
6. **自包含 `/setup-qa-workflow` 一键初始化**：合并原 `setup-matt-pocock-skills` 的问题跟踪器、分诊标签与领域文档配置能力，移除独立前置技能；内置 6 个通用脚本（核心 4 模块 + `qa-browser-helper.mjs` + `qa-worktree.mjs`）与 `qa-rules.template.mjs` 插件骨架，完全自包含、幂等安装。

## 后果

- **收益**：消除台账维护负担与中途复审空转；交付构建不再因并发清理产物互踩；新项目一次 `/setup-qa-workflow` 即可接入完整闭环；核心物理预算防止补丁熵增。
- **迁移影响**：
  - 依赖 Schema 4 `qa-check` / `qa-run` / `review-package` 的宿主仓库升级技能后，需运行 `/setup-qa-workflow` 按差异提示迁移到 `tooling/scripts/qa/cli.mjs` 4 原语与 `qa-rules.mjs` 插件（安装器默认不强行覆盖既有定制）；
  - 旧 `.scratch/` 中的 `qa-plan.md` 不再被新引擎读取；
  - 插件清单由 20 个技能调整为 22 个：移除 `setup-matt-pocock-skills`，新增 `triage`、`wayfinder`、`resolving-merge-conflicts`；`scripts/uninstall.sh` 会自动清理旧版遗留的 `setup-matt-pocock-skills` 目录。
