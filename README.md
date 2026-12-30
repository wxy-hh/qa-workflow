# qa-workflow

> QA = Quality Assurance，质量保证——以质量保证为纲的研发闭环工作流（Schema 7）。
> 一套可安装的 Agent 技能包：把「需求对齐 → 规格 → TDD 与执行期证伪 → 真实浏览器验收 → 单轮独立审查 → 三态核验交付」固化成 Claude Code / Codex / Kimi Code 等编码 Agent 的默认动作。

**English**: An installable agent-skills pack (Schema 7) that turns QA into a closed-loop engineering workflow for coding agents (Claude Code, Codex, Kimi Code, and any agent supported by the [skills](https://skills.sh) installer). Its stack-neutral 4-module engine exposes four orthogonal CLI primitives (`init` / `check` / `review` / `ship`) with runtime-dependency OIDs, TS AST diff-scoped falsification, isolated single-package mutation testing, structured browser `QA_PROBE` contracts, a single context-folded review package with one-shot sealing, and a three-state ship receipt with tamper-evident human sign-off. Docs and prompts are primarily in Chinese; vendored upstream skills remain in English.

---

## 为什么存在

编码 Agent 的三大失效模式：**需求没对齐就写码**、**声称完成却无证据**、**审查靠自觉**。本工作流的对策是三层结构：

- **软约束**：技能提示词定义默认动作与三车道剪裁（快 / 标准 / 慢），什么时候该拷问、什么时候必须跑真实浏览器验收；
- **机器证伪**：不维护散文计划、不逐行填对账台账；一切证据落在测试源码、TS AST 变异门禁、结构化 `QA_PROBE` JSON 与 `_qa/state.json` / `ship-receipt.json`；
- **单轮独立审查 + 人类硬闸门**：全量独立审查严格封顶 1 轮（已废除中途微复核），残余争议与豁免写入 `unresolvedForHuman[]` 交人类 `--accept-human` 防篡改签章；git 提交需用户确认，Agent 永不自己合闸。

流水线核心规范见 [skills/engineering/setup-qa-workflow/templates/qa-workflow.md](./skills/engineering/setup-qa-workflow/templates/qa-workflow.md)（安装后在宿主项目落地为 `docs/agents/qa-workflow.md`），实施细则参考书见 [docs/guide.md](./docs/guide.md)，架构演进决策见 [docs/adr/0049-schema-7-four-primitive-unified-pipeline.md](./docs/adr/0049-schema-7-four-primitive-unified-pipeline.md)。

## 流水线全景

```
[1. 需求对齐]   /grill-with-docs → 厘清边界，沉淀 GLOSSARY / ADR
[2. 规格确立]   /to-spec → .scratch/<feature>/spec.md（含 ## 交付命令 或 构建豁免）
[3A. 拆票]     /to-tickets（慢车道拆工单并标明 Covers） → /qa-test-planner → qa init
[3B. 接缝规划]  /qa-test-planner（标准车道：P0/P1 接缝、VisualTarget 与 qa init 基线）
[4. 编码实现]   /implement（默认单会话串行，TDD 红绿循环）
[5. 浏览器验收] 触及核心链路时执行真实浏览器验收，输出结构化 QA_PROBE 证据并 qa check --run browser-*
[6. 单轮审查]   qa review（生成单一无损折叠 _qa/review-package.md）→ 用 Skill 调用 /code-review 写 review.json → review --seal（不可逆封存）
[7. 三态交付]   修复核验 → qa ship（三态核验 + 环境探活 + 同目录构建互斥的并发交付命令）→ ship-receipt.json + report.md → 人工 --accept-human 终审
```

中小型改动按三车道剪裁：快车道（文案/样式/纯文档/纯测试/≤3 文件确定性小修）走轻量直审；标准车道（单会话可完成的生产行为变更）串行闭环；慢车道（≥3 张有依赖工单或跨多包契约协同）允许最多 2 个互不阻塞的实现子代理。

## 引擎架构与产物（Schema 7）

核心引擎只有 **4 个跨项目通用模块**（核心 `LOC ≤ 2000`、TS AST 正则 `< 50`、零宿主私货、严格无环），统一入口为 `tooling/scripts/qa/cli.mjs`：

| 命令 | 时机 | 作用 |
| --- | --- | --- |
| `node tooling/scripts/qa/cli.mjs init <dir> -- <scope...>` | 写第一行代码前 | 用临时 `GIT_INDEX_FILE` 计算 `baseTreeOid` 固化基线（零污染 `.git/index`）；`--add` 默认按 `baseCommit` 合并 |
| `node tooling/scripts/qa/cli.mjs check <dir>` | 实现与验收期 | 并发 `typecheck/lint/affected_tests`（引擎改动自动路由 `qa_engine_tests`）+ Diff-Scoped TS AST 预检 + 安全并行单包源码变异 + 双树 `codeTreeOid`/`runtimeDepsOid` 依赖闭合 + 结构化 `QA_PROBE` 守卫 |
| `node tooling/scripts/qa/cli.mjs review <dir>` | `check` 全绿后 | 生成单一无损折叠审查包 `_qa/review-package.md`；`--seal` 校验一次性 `nonce` 封存 `review.json`（禁止重封与审后偷改） |
| `node tooling/scripts/qa/cli.mjs ship <dir>` | 修复后交付 | 三态核验（反假修复、Post-Review 作用域守卫、`probeContract` 契约验真、单文件 100% 豁免强制升级人工签章）+ 环境探活 + 交付命令执行（非构建命令并发，同目录构建互斥串行）→ 防篡改 `ship-receipt.json` 与 1 页 `report.md` |

`ship`（含 `--accept-human`）统一三态退出码：**`READY → 0`、`NEEDS_HUMAN_DECISION → 2`、`BLOCKED → 1`**。部分签章未签完返回 `2`；交付命令失败或 `--decision reject` 判 `BLOCKED` 返回 `1`。`READY` 只表示机器校验与交付命令通过，不替代人工终审。

### 核心零私货与项目规则插件

`/setup-qa-workflow` 会把 **6 个通用脚本**安装到宿主项目的 `tooling/scripts/`，并按项目探测结果生成插件 `tooling/scripts/qa-rules.mjs`：

- `qa/cli.mjs`：4 原语 CLI 入口与三态退出码；
- `qa/core-git.mjs`：双树 OID、diff 解析、基线初始化与临时 worktree 辅助；
- `qa/falsify.mjs`：TS AST 预检（自动探测宿主 `typescript`，无则降级凭据检查）、单包变异门禁、`runCheck` 缓存与脚本绕过/混改拦截；
- `qa/review-once.mjs`：单轮折叠审查包、`seal` 与 `ship` 三态核验及目录互斥调度；
- `qa-browser-helper.mjs`：浏览器几何/触控热区/探针 `QA_PROBE` 发射辅助；
- `qa-worktree.mjs`：隔离 worktree 创建与只读 `finish` 预演复用；
- 宿主插件 `qa-rules.mjs`（源自内置 `qa-rules.template.mjs`）：`__IN_SCOPE__`、`__PACKAGE_ROOT__`、`__WORKSPACE_PACKAGES__`、`__CHECK_COMMANDS__`、`__AFFECTED_TEST_ARGV__`、`__MUTATION_RUNNER__` 替换后决定跑哪些测试、单包变异 runner 以及可选项目 AST 规则。

## 安装

分**用户级**（本机所有项目可用）与**项目级**（随仓库提交，团队 clone 共享）两种作用域，按需要选择。

### Claude Code

**用户级**：

```bash
claude plugin marketplace add wxy-hh/qa-workflow
claude plugin install qa-workflow@wxy-hh
```

**项目级**（二选一）：

- **方式 A：技能入库，clone 即用（推荐团队场景）**——在宿主仓库根目录执行一行安装脚本（自动平铺到正确目录，避免手工拷贝搞错层级。注意 `skills/` 下的 `engineering/`、`productivity/` 只是本仓库的源码分组，运行时要求 `.claude/skills/<技能名>/SKILL.md` 一层结构，**不要连分组目录一起拷**）：

```bash
curl -fsSL https://raw.githubusercontent.com/wxy-hh/qa-workflow/main/scripts/install.sh | bash
# Kimi Code 项目级目录：curl -fsSL <同上地址> | bash -s -- ./.agents/skills
```

  脚本幂等、只覆盖本包自带的技能，不碰目录中的其他技能。然后 `git add .claude/skills` 提交，成员 clone 即用（首次需信任工作区）；跟进本仓库更新时重跑同一行命令即可。
- **方式 B：插件机制项目作用域**——本机已 add 过市场的前提下执行：

```bash
claude plugin install qa-workflow@wxy-hh --scope project
```

### Codex

**用户级**：

```bash
codex plugin marketplace add wxy-hh/qa-workflow
codex plugin add qa-workflow@wxy-hh
```

**项目级**：在宿主仓库提交 `.codex/config.toml`（项目需已被 trust）：

```toml
[plugins."qa-workflow@wxy-hh"]
enabled = true
```

### Kimi Code / 其他 agent（经 skills.sh 安装器）

```bash
npx skills@latest add wxy-hh/qa-workflow            # 按提示选择你的 agent
```

## 快速开始（安装后初始化）

技能装好后，在**宿主项目**里执行（全程由 Agent 完成，无需手动拷贝模板）：

0. **确认技能可见**：重开会话，确认能看到 `setup-qa-workflow`、`qa-test-planner`、`to-spec`、`implement`、`code-review` 等技能；
1. **运行 `/setup-qa-workflow`**（单入口自包含安装，已内置问题跟踪与工程约定初始化，**无需再跑其他前置配置技能**）：
   - 探测仓库远端、工作区包结构、包管理器与脚本、源码目录与测试运行器、浏览器能力；
   - 与你确认 Section A–E：问题跟踪器（GitHub / GitLab / 本地 Markdown `.scratch/`）、分诊标签（仅当已装 `triage` 技能时询问）、领域文档布局、QA 引擎参数与目标指令文件（`CLAUDE.md` 或 `AGENTS.md`，绝不写符号链接假路径）；
   - 生成 `docs/agents/{issue-tracker,domain,qa-workflow,...}.md`，复制 6 个通用脚本到 `tooling/scripts/` 并生成宿主插件 `qa-rules.mjs`；
   - 向指令文件原地写入/更新 `## Agent skills` 与 QA 门禁区块（幂等，不覆盖周边定制），并按 `templates/skill-customizations.md` 补齐技能定制。
2. **自检**：安装器会自动执行冒烟检查（`cli.mjs --help` 输出 4 原语、`qa-rules.mjs` 可加载 `mutationConfig` 与 `checkCommands`、探测 `typescript` 是否可用）。
3. 之后正常提需求即可，Agent 会按 `CLAUDE.md`/`AGENTS.md` 中的门禁准则执行。

## 日常使用（口令速查）

| 场景 | 口令 | 走向 |
| --- | --- | --- |
| 新特性（标准车道，单会话） | 直接描述需求或「用 qa-workflow 做 XXX」 | `grill` → `to-spec` → `qa-test-planner` → `implement` → `qa check` / 浏览器 `QA_PROBE` → `qa review` + `code-review` → `qa ship` |
| 复杂特性（慢车道） | 明确要求拆票/慢车道 | `grill-with-docs` → `to-spec` → `to-tickets` → `qa-test-planner` → `implement-spec`（最多 2 并行）→ 审查与交付 |
| 小型修复（快车道） | 直接描述 bug 或文案/样式修改 | 快车道轻量闭环（纯测试修复豁免浏览器阶段） |
| 缺陷排查 | `/diagnosing-bugs` | 复现红灯签名、假设插桩验证后再修复 |
| 计划没想清楚 | `/grill-me` | 逐题拷问决策树直到收敛 |
| 会话交接 | `/handoff` | 跨人写 `docs/handoff/`，同机写 `.scratch/<feature>/handoff.md`（附 `_qa/state.json` 指针） |
| 会话复盘 | `/retro` | 以 `_qa/events.jsonl`、审查凭据与工具轨迹为准沉淀改进 |

### 思维快捷键

方案讨论中如果还有可能改变决定的疑点，Agent 可以在回答末尾推荐一条[思维快捷键](./skills/engineering/setup-qa-workflow/templates/prompt-shortcuts.md)。比如讨论自动重试时，可能提示「用二阶思考推演下游变慢后的影响」。可以直接回复「用二阶思考」，建议只有一个时也可以说「按你推荐的来」。忽略建议不会被追问。说「本次会话不要推荐」可暂停提醒，仍能主动使用口令。

新装项目默认启用。已有项目更新技能并重跑 `/setup-qa-workflow` 后，会保留本地 `docs/agents/prompt-shortcuts.md`。旧文档缺少「主动推荐」一节时，按需手动合并该节及所需口令即可启用。见[试用与复盘示例](./docs/guide.md)。

## 更新、卸载与重装

- **更新**：插件通道用 `claude plugin update qa-workflow@wxy-hh` 或市场源更新；脚本安装方式重跑 `scripts/install.sh`。已安装到宿主仓库的引擎与规范升级时，重跑 `/setup-qa-workflow`（有幂等护栏：已有 `qa-rules.mjs` / `qa-workflow.md` 或核心脚本不直接覆盖，会报告差异供确认）。
- **卸载**：运行 `scripts/uninstall.sh`（按 `plugin.json` 清单删除本包技能，并兼容清理 0.x 版本遗留的已合并旧配置目录），或按 Claude Code / Codex 插件机制卸载。
- **setup 生成物清理**（按需）：移除指令文件中的 QA 指令块、`docs/agents/qa-workflow.md`、`tooling/scripts/qa/` 与 `qa-rules.mjs`（若该仓库不再使用本工作流）。

## 浏览器工具依赖（可插拔）

阶段 5 需要真实浏览器自动化工具，**本包不捆绑**，按宿主能力与视口需求选择：

- **Playwright**（轻量 DOM/视口断言、无需桌面登录态时优先）：探针脚本用 `qa-browser-helper.mjs` 的 `createMarker()` / `emitQaProbe()` 输出结构化 `QA_PROBE` JSON；原生驱动建议宿主声明根级 `playwright` 依赖；
- **`ego-browser`**（需复用桌面真实登录态时）：在可见窗口完成交互并通过 `emitQaProbe` 输出 `QA_PROBE`；
- 浏览器探针命令用 `node tooling/scripts/qa/cli.mjs check <dir> --run browser-<标签> -- <命令>` 登记 `kind: 'browser'` 证据；仅有 `exit 0` 而无 `QA_PROBE` 判为 `BROWSER_NO_STRUCTURED_PROBE`。

## 仓库导览

```
skills/engineering/   工程技能（18 个）：setup-qa-workflow（自包含安装器与模板）、qa-test-planner、
                      to-spec、to-tickets、implement、implement-spec、tdd、code-review（含 references/）、
                      pr、retro、grill-with-docs、diagnosing-bugs、improve-codebase-architecture、
                      codebase-design、domain-modeling、triage、wayfinder、resolving-merge-conflicts
skills/productivity/  效能技能（4 个）：grill-me、grilling、handoff、writing-great-skills
docs/qa-workflow.md   核心规范（与技能内 templates/qa-workflow.md 同步）
docs/guide.md         实施细则与常见问题参考书
docs/adr/             历史架构决策记录与 Schema 7 统一决策（0049）
tests/                Schema 7 引擎与文档契约测试（针对技能模板内的 6 个通用脚本正本直接测试）
```

## 与上游的关系

本仓库多数基础技能 vendored 自 [mattpocock/skills](https://github.com/mattpocock/skills)（MIT），并打入了 qa-workflow Schema 7 定制（见 [NOTICE](./NOTICE)）。自研部分为 `setup-qa-workflow`、`qa-test-planner` 及 Schema 7 引擎与文档体系。

## 贡献

提交前请在本仓库根目录运行：

```bash
npm install   # 仅安装 devDependencies（typescript）供引擎 AST 测试使用
npm run check # 依次执行 node scripts/lint.mjs 与 node --test tests/*.test.mjs
```

`lint.mjs` 校验技能 frontmatter、宿主私货词、Markdown 内部链接、`plugin.json` 与磁盘技能一一对应及模板占位符白名单；测试套件覆盖 4 模块引擎的 LOC/正则物理预算、零宿主私货、构建目录互斥、三态退出码与全链路集成。

## License

MIT © 位笑雨（vendored 上游技能 © Matt Pocock，MIT，详见 [NOTICE](./NOTICE)）
