# dsh-tui-skill-porter

> **Get a skill working in dsh-TUI — by shipping it as a plugin.**

**在 dsh-TUI 里用上 skill——通过插件方式装进来。** dsh-TUI 默认不自动发现外部技能，技能必须以插件形式注册；本指南：把 DSH Core（或别处、或自己创建的）技能打包成 TUI 插件，从而在 TUI 上可以使用 skill。

---

## ✨ 为什么需要这个 skill

### dsh-TUI 的困境

dsh-TUI 在 `dsh-base` 之上打**减法补丁**：core 服务（`ctx.agents`/`ctx.tools`/`ctx.llm`）齐全（`@deepseek-ai/dsh-base` 就在 profile 的 `bundles[0]`），但它默认关掉了技能自动发现的两行：

| 被关掉 | 后果 |
|--------|------|
| `skill-filesystem` | 不再自动发现 `~/.dsh/skills`、`~/.agents/skills`、项目 `.agents/skills` 下的 `SKILL.md` |
| `tool-skill` | 模型侧 `skill` 工具消失，`<available_skills>` 目录注入消失 |

**结果：Core 里"开箱即用"的技能，在 TUI 里必须在插件中显式注册** —— 这是"必须自己注册 skill"的真正原因，不是能力缺失，是自动发现那条路被默认关了。

| 问题 | 根源 |
|------|------|
| **技能不自动出现** | TUI 默认禁用 `skill-filesystem` + `tool-skill` 两行（见 `cordis.patch.yml`） |
| **Core 插件不能直接搬** | Core 插件靠自动发现 + provider；TUI 关了发现，需在 `apply()` 里显式注册 |
| **注册入口辨析** | `registerProvider()` 与 `register()` 在 TUI 上**都存在**（同一 registry 的两个入口），区别在正文加载策略 |
| **Preset 层遮蔽 Host 层** | 同名技能时 preset 层条目胜出；用户级技能目录若与插件技能重名会被遮蔽 |

**结果：想用 DSH Core 的成熟技能/插件，在 TUI 里得重新适配。**

---

### 这个 skill 解决什么问题

**把 DSH Core 的技能/插件迁移到 TUI 的方法论工具化。**

装上这个 skill，你可以：

| 场景 | 用法 |
|------|------|
| **迁移 DSH Core 技能到 TUI** | `/dsh-tui-skill-porter` → 给出迁移步骤、API 对照、避坑清单 |
| **把已有 skill 注册成 TUI 插件** | `/dsh-tui-skill-porter` → 技能目录 → 插件结构 → 注册验证 |
| **调试插件不加载** | `/dsh-tui-skill-porter` → 给出调试清单、验证命令、常见报错对照 |
| **发布插件** | `/dsh-tui-skill-porter` → 给出预发布清单、版本管理、CI/CD 配置 |

---

## 🚀 快速开始

### 安装

```bash
# 从 GitHub 直接安装（推荐）
dsh plugin --profile dsh-tui add https://github.com/Jensenwgd/dsh-tui-skill-porter.git

# 或从本地安装
dsh plugin --profile dsh-tui add "file:~/path/to/dsh-tui-skill-porter"
```

> **Windows 提示**：`dsh plugin add` 的依赖安装委托给 **pnpm**（TUI 启动器也会检测 pnpm 是否可用，缺失时提示 `npm install -g pnpm`）。在 PowerShell 中本地开发时直接 `pnpm install` 即可，**不要**用会拉起 WSL 的裸 `bash` 调用（Git Bash 需全路径 `& "C:\Program Files\Git\bin\bash.exe" -c '...'`）。

### 批准 agent skills（pnpm 审批）

安装输出若出现 `Agent skills awaiting approval: <pkg>`，需显式批准技能才会注册：

```bash
# 先查待批项的确切标识符（git 源安装时 key 是完整 codeload tarball URL，不是裸包名）
pnpm permissions list

# 批准（把 <id> 替换为上一步列出的完整待批条目）
pnpm approve "<id>"
```

注意两点：

- 裸包名 `pnpm approve dsh-tui-skill-porter` 会报 `not awaiting approval`——git 源安装时 pending 条目的 key 是 codeload tarball URL，必须用 `pnpm permissions list` 里复制的完整标识符。
- **git 源每次升级 commit，tarball URL 变化 → 技能重新进入待批状态，需再次 approve**。这是 by design 的供应链安全行为（权限按内容 hash 锚定），代价是升级时多一步审批。

### 安装时出现 `ERR_PNPM_NO_AGENT_SKILLS_DIR` 可忽略

安装输出若抛红色 `There is no agent skill directory to link the approved skills` 并返回 exit code 1，**无需处理**——包本体已写入 `node_modules`，技能也已注册，可直接跑 `node scripts/doctor.mjs` 验证。

这只是 pnpm 试图把技能符号链接到 `.claude/skills`，而 dsh-tui profile 未声明该目录；dsh-TUI 并不读这个目录，技能是直接从 profile `node_modules` 通过插件 `apply()` 注册的。

### 若遇 `git-hosted plugins build on install via their prepare script`，加 allowBuilds

pnpm 默认阻断 git-hosted 插件的 `prepare` 脚本，安装会失败并提示 `add the exact key ... under allowBuilds`。在 profile 的 `pnpm-workspace.yaml` 里加允许项即可：

```yaml
allowBuilds:
  dsh-tui-skill-porter: true
```

若换成本地 `file:` 源则不受此限制。

### 开始迁移一个 skill

安装完成后，你手里应该已经有了要迁移的 skill（通常来自 DSH Core）。把它放进插件的 `skills/` 目录：

```bash
# 示例：把 DHS Core 的某个 skill 复制进插件
cp -r /path/to/dsh-core/skills/my-skill dsh-tui-skill-porter/skills/my-skill
```

要求：

| 要求 | 说明 |
|------|------|
| 一个 skill 一个子目录 | `skills/<skill-name>/SKILL.md` |
| 字节一致 | 复制过去不要改内容，`verify-migration.mjs` 会检查零差异 |
| 带 frontmatter | `SKILL.md` 顶部要有 `---` 包裹的 `name`、`description`、`whenToUse` |

复制完成后，按这个顺序验证：

```bash
pnpm build                                    # 重建插件
node scripts/verify-migration.mjs --self      # 安装包资产完整性
node scripts/check-manifest.mjs               # dsh-plugin.json 形状
node scripts/test-register.mjs                # 无头注册测试（无 settle-wait）
node scripts/doctor.mjs                       # 六合一健康检查
```

全部通过后，重启 TUI，`/skill` 就能看到迁进来的技能。

### 重启 TUI 并验证（新装通常无需重启）

```bash
dsh-tui
```

> **TUI 会热加载新装插件**：`dsh plugin add` 完成后正在运行的 TUI 自动收编，
> `/skill` 直接可见。需**托盘退出 → 重开**的仅两种情况：升级**已加载**的插件
> （旧模块在 import 缓存里，热加载不会重新 `apply()`）；热加载失败（`/plugin list`
> 状态异常）时的兜底。

进会话后：

```bash
/skill          # 应该看到 dsh-tui-skill-porter 技能
/dsh-tui-skill-porter  # 查看插件开发指南
```

### 非交互验证（headless / CI）

斜杠命令敲不进 CI，也敲不进 headless agent 会话。装好后先跑这几条：

```bash
node scripts/doctor.mjs                        # 六合一健康检查
node scripts/verify-migration.mjs --self       # 安装包资产完整性
node scripts/check-manifest.mjs                # manifest v0.15 形状
node scripts/check-skill-size.mjs               # SKILL.md 幸存区布局契约
node scripts/test-register.mjs                 # mock-ctx 无头注册测试
node scripts/check-registration-sync.mjs       # 同步注册回归门
```

## ⚠️ Porter 的边界与局限性

skill Porter 只做一件事：**把你已经准备好的 skill 目录，打包成 dsh-TUI 插件，注册进 TUI，验证通过后就能在 `/skill` 里看到。**

它**不做** skill 内容方面的任何适配或增强：

- 不修改你 skill 的 `SKILL.md` 正文；
- 不改动 skill 的逻辑、提示词、工具定义；
- 不把 Core 里的特性“移植”到 TUI 里；
- 不保证被迁移的 skill 在 TUI 上一定能工作——能不能用，取决于 skill 本身和 TUI 的兼容性，那是你的事。

Porter 的职责到此为止。你负责 skill 是什么、来自哪里、能不能工作；Porter 负责把它注册成一个 dsh-TUI 插件，完事儿。

## 🤖 给 AI Agent 的提示词示例

**Agent 是什么？**

Agent 就是你正在对话的这个 AI 助手。它可以帮你完成 skill Porter 的全部中间步骤：去网上找到要迁移的 skill、把文件复制进插件的 `skills/` 目录、运行构建和验证脚本、甚至帮你调用 `dsh plugin add` 安装。

skill Porter **本身不自动从网上抓取 skill**——它只负责把你已经准备好的本地 `skills/` 目录打包成 dsh-TUI 插件、验证并注册。Agent 的作用，就是弥补"从网上找 skill 到把文件放进 `skills/`"这个中间 gap。

### 示例 1：迁移 DSH Core 的某个 skill 到 TUI

```
请帮我用 dsh-tui-skill-porter 把 DHS Core 的 superpowers 技能迁移到 dsh-TUI。

步骤：
1. 先查找 DHS Core 仓库里 superpowers skill 的源码目录；
2. 把它复制到本插件的 skills/superpowers/ 下，保持字节一致；
3. 运行 pnpm build；
4. 跑完整的验证：node scripts/verify-migration.mjs --self、check-manifest、test-register、doctor；
5. 跑完 dsh plugin --profile dsh-tui add "file:$(pwd)" 安装到 TUI；
6. 重启 TUI，确认 /skill 里能看到 superpowers。
```

### 示例 2：迁移已有 skill（包括你自己写的）

```
请帮我用 dsh-tui-skill-porter 把一个已有的 skill 注册成 dsh-TUI 插件。

步骤：
1. 确认你的 skill 目录里有 SKILL.md，顶部带 name、description、whenToUse frontmatter；
2. 把整个 skill 目录复制到本插件的 skills/<skill-name>/ 下，保持字节一致；
3. 运行 pnpm build；
4. 跑完整的验证：node scripts/verify-migration.mjs --self、check-manifest、test-register、doctor；
5. 跑完 dsh plugin --profile dsh-tui add "file:$(pwd)" 安装到 TUI；
6. 重启 TUI，确认 /skill 里能看到这个 skill。
```

### 示例 3：调试已安装插件不加载

```
我的 dsh-TUI 插件安装后 /skill 里看不到技能，请帮我调试。

步骤：
1. 跑 node scripts/doctor.mjs 做六合一健康检查；
2. 跑 node scripts/test-register.mjs 确认注册是否同步、无竞态；
3. 跑 /plugin list 和 /skill 查看注册状态；
4. 根据检查结果给出修复建议，我执行命令。
```

### 关键边界

- **skill Porter 不自己联网抓取 skill**。它只处理你已经放在本地 `skills/` 目录里的技能。
- 从网上找 skill、下载、复制到 `skills/`，这些中间步骤需要你自己做，或者让 Agent 帮你做。
- 迁移完成后，升级插件遵循"先 `dsh plugin remove`，再 `dsh plugin add` 新版"。

---

---

## 🧪 测试环境

| 组件 | 版本 |
|------|------|
| **dsh-TUI** | `0.20.2` |
| **DSH Core** | `0.2.2-rc.5` |

> 迁移 superpowers v0.5.0 全流程验证通过，15 个技能逐字节与源一致。

---

## 🔍 验证脚本

插件自带 7 个脚本，装好后即可在安装包里直接跑，无需 clone：

| 脚本 | 用途 |
|------|------|
| `verify-migration.mjs <src> <dst>` | 两棵技能树字节级完整性校验（exit 0 = 零差异） |
| `verify-migration.mjs --precheck <src>` | 迁移前扫描 TUI 不友好模式，**只警告不阻塞** |
| `verify-migration.mjs --diff <a> <b>` | 行级差异，区分「内容不同」与「仅行尾不同」 |
| `verify-migration.mjs --self` | 安装包自身资产完整性 |
| `check-manifest.mjs` | `dsh-plugin.json` 是否符合 v0.15 |
| `check-skill-size.mjs` | SKILL.md 是否满足截断幸存区布局契约 |
| `check-docs.mjs` | 技能正文是否仍在教正确的 API（防禁言门禁） |
| `check-registration-sync.mjs` | 入口是否同步注册（防竞态门禁） |
| `test-register.mjs` | 无头 mock-ctx 注册测试 |
| `doctor.mjs` | 上述检查一次性全跑 |

### 行尾陷阱

同一份内容在 Windows 上可能有两种字节形态：git checkout 默认 CRLF，pnpm 安装保持 LF。直接比 SHA256 会误报「仓库比安装版新」。

```bash
node scripts/verify-migration.mjs --diff <a> <b>
# 输出 LINE-ENDINGS ONLY → 内容相同，只是行尾不同
```

仓库已加 `.gitattributes`（`* text=auto eol=lf`）从源头消除歧义；脚本同时输出 `sha256` 与 `sha256-norm`（CRLF→LF 归一化）两列，跨渠道比对请用 normalized。

---

装好后，`dsh-tui-skill-porter` skill 即可在 TUI 会话中正常使用，例如：

```
你：「用 dsh-tui-skill-porter skill 帮我把 DSH Core 最新的 superpowers 迁移到 TUI」
模型：[给出迁移清单、API 对照表、避坑指南]

你：「用 dsh-tui-skill-porter skill 把我已有的 skill 注册成 TUI 插件，并验证能不能加载」
模型：[给出注册步骤、验证命令、常见报错对照]

你：「用 dsh-tui-skill-porter skill 帮我调试插件为什么不加载」
模型：[给出调试清单、验证命令、常见报错对照表]
```

### 实际产物：TUI 版 Superpowers

上面第二个例子不是假想——**我们真的用这个方法把 DSH Core 的 `superpowers` v0.5.0 迁移到了 TUI**，产物就是：

**[dsh-tui-superpowers](https://github.com/Jensenwgd/dsh-tui-superpowers)** — 15 个纯 superpowers 技能（brainstorming、TDD、systematic-debugging、writing-plans、code review 等），从 DSH Core 适配版 superpowers v0.5.0 移植。

**想直接用？** 一条命令：

```bash
dsh plugin --profile dsh-tui add https://github.com/Jensenwgd/dsh-tui-superpowers.git
```

重启 TUI 后 `/skill` 即可看到 15 个技能（新装通常热加载即见，无需重启）。这就是这个 skill 指导迁移出来的成品——你可以照搬这个路径，迁移你想要的任何 DSH Core 技能。

---

## 📋 核心内容

| 章节 | 内容 |
|------|------|
| **迁移 skill 到插件** | 技能目录 → 插件结构 → 注册验证 |
| **迁移指南** | DSH Core → TUI 关键差异对照、迁移步骤、避坑清单 |
| **调试指南** | 验证命令、调试清单、常见报错对照表 |
| **测试指南** | 本地开发工作流、自动化构建脚本 |
| **发布指南** | 预发布清单、版本管理、CI/CD 配置 |
| **维护指南** | 技能更新、依赖升级、常见问题 |

---

## 🔑 核心差异速查

| DSH Core | dsh-TUI |
|----------|---------|
| 技能自动发现：`~/.dsh/skills`、项目 `.agents/skills` 等目录扫描 | 自动发现默认关闭（`skill-filesystem`、`tool-skill` 两行被 TUI patch 禁用） |
| `ctx.skills.registerProvider({ list, get })` 与 `ctx.skills.register({...})` | 同两个入口都存在（同一 registry），按技能形态二选一 |
| Provider 行落在调用上下文的 scope 层（preset 挂载 → preset 层） | 插件 `apply()` 在 Host 层挂载 → 全局层，每个会话可见 |

注意：`registerProvider()` **并非 Core 专属**。TUI 的 `ctx.skills` 同样提供它，且 `SkillRegistration`（`register()` 的入参类型）也允许带 `resourceBase`。真正要选的是**两条路线**：

| | 路线 A：静态 `register()` | 路线 B：`registerProvider()` + `resourceBase` |
|---|---|---|
| 适用 | 纯文档技能，无 `scripts/`/`references/` | 带脚本、相对路径资源、技能数量多 |
| 正文加载 | 启动时全量预载进 catalog | `list()` 只出摘要，`get()` 按需加载 |
| 相对路径 | 不带 `resourceBase`，模型无法定位资源 | `resourceBase: { kind: 'directory', path }` 定位到 skill 目录 |
| 代码量 | 少（读目录循环注册） | 中（照抄官方 `dsh-superpowers-preset/lib/skills.js` 结构） |

`dsh-tui-superpowers` 现走路线 B；本仓库（`dsh-tui-skill-porter`）保留路线 A 的静态模板作对照示例。

---

## 📋 迁移 DSH Core 插件到 TUI 核心差异

| DSH Core | dsh-TUI | 操作 |
|----------|---------|------|
| 技能自动发现（`skill-filesystem` + `tool-skill`） | 这两行被 TUI patch 默认禁用 | 在插件 `apply()` 里显式注册技能 |
| `registerProvider({ list, get })` 动态按需 | 同一入口同样存在 | 带资源/多技能选路线 B；纯文档选路线 A |
| `register()` 静态全量预载 | 同一入口同样存在，`SkillRegistration` 允许带 `resourceBase` | 技能少、纯文档时用 |
| 正文全量进 catalog | 按需加载 | 路线 B 下 catalog 只含摘要 |

选择依据：

- 技能带 `scripts/`、`references/` 相对资源，或技能数量多 → **路线 B**（`registerProvider()` + `resourceBase`，照抄 `dsh-superpowers-preset/lib/skills.js` 结构）
- 纯文档、单技能、要最小改动 → **路线 A**（静态 `register()`，保留作对照）

---

## 📋 迁移检查清单

- [ ] `package.json` name/entry/exports 正确
- [ ] `cordis.patch.yml` 插入正确
- [ ] `dsh-plugin.json` id/entry/apiVersion 正确
- [ ] `tsconfig.json` outDir: "lib" (不是 lib/types)
- [ ] `package.json` files 包含 "skills"
- [ ] `pnpm build` 成功产出 `lib/index.js`
- [ ] `dsh plugin --profile dsh-tui add file:../my-plugin` 安装成功
- [ ] `/skill` 能看到技能（新装热加载，通常无需重启）
- [ ] `/skill-name` 直接调用生效

---

## 📦 本地开发

```bash
# 克隆仓库
git clone https://github.com/Jensenwgd/dsh-tui-skill-porter.git
cd dsh-tui-skill-porter

# 安装依赖
pnpm install

# 构建 + 一键验证（资产/manifest/布局/无头注册）
pnpm verify

# 本地安装到 dsh-tui
dsh plugin --profile dsh-tui add "file:../dsh-tui-skill-porter"

# 重启 TUI 验证（新装热加载，通常无需重启；升级已加载插件需托盘退出重开）
dsh-tui
/skill  # 应该看到 dsh-tui-skill-porter
/dsh-tui-skill-porter  # 测试触发
```

Windows 一键开发脚本（构建 + 重装 + 验证）：

```powershell
.\dev.ps1              # 默认 profile dsh-tui
.\dev.ps1 -Profile x   # 其他 profile
```

发布包内含 `src/` 与 `tsconfig.json`——不看仓库也能审计源码、就地改技能后 `pnpm build` 重建。包内还含 `tests/`（`run-gates.mjs` 发布门禁）和 `scripts/`（7 个自检脚本），装好后即可在安装包里直接跑，无需 clone：

### 卸载

```bash
# 从 profile 卸载（先卸载，再删本地源码）
dsh plugin --profile dsh-tui remove dsh-tui-skill-porter

# 可选：删除本地源码目录
rm -rf dsh-tui-skill-porter
```

### 升级

已安装的插件升级，推荐**先卸载旧版，再安装新版**，不要直接覆盖 `add`：

```bash
# 1. 先卸载旧版
dsh plugin --profile dsh-tui remove dsh-tui-skill-porter

# 2. 再安装新版（GitHub 源或本地 file: 源）
dsh plugin --profile dsh-tui add https://github.com/Jensenwgd/dsh-tui-skill-porter.git
# 或者
dsh plugin --profile dsh-tui add "file:~/path/to/dsh-tui-skill-porter"
```

直接 `add` 新版而不先 `remove`，可能因插件已存在而被拒绝，或导致热加载时旧版残留，建议按上面两步走。

> **Git 源升级注意**：从 GitHub 安装时，每次 commit 都会生成新的 tarball URL，pnpm 会把技能重新放入待批状态。升级后需再次运行 `pnpm permissions list` 找到待批条目的完整标识符，再 `pnpm approve "<id>"`，技能才会重新注册。

> **关于 `dsh-tui-superpowers`**：它是独立发布的成品包（基于 DSH Core superpowers v0.5.0 的快照），不承诺持续维护新版。有新版时直接重装 `dsh-tui-superpowers` 即可，不经过 skill porter。 skill porter 的职责是帮你把 DHS Core 的任意 skill 迁移成 dsh-TUI 插件；上游 skill 有更新时，重新用 skill porter 迁移一次即可。

---

## 📋 发布清单

- [ ] `pnpm build` 成功
- [ ] `pnpm verify` 全过（资产 / manifest / 布局 / 无头注册）
- [ ] `node scripts/verify-migration.mjs <src> <dst>` exit 0（迁移场景）
- [ ] `npm pack --dry-run` 文件清单正确
- [ ] 版本号三处同步（`package.json` + `dsh-plugin.json` + git tag）
- [ ] `lib/` 已提交，让使用方无需构建即可运行
- [ ] `git tag v0.x.x && git push origin main --tags`

---

## ⚠️ 适用范围：两条路线

本方法论覆盖两条迁移路线，按技能形态选择，**不是**"只能静态搬运纯文档技能"。

### 路线 A：静态 `register()`（少量技能，可带 `resourceBase`）

- 技能数量少，正文全量预载的 token 成本可接受
- 纯 Markdown 技能最直接；若带 `references/`/`scripts/` 相对资源，在 `register()` 上传 `resourceBase`（rule 2）让相对路径按技能目录解析（本仓库的指南 skill 即此例：单技能 + 一个 `references/` 集，`register()` 带 `resourceBase`）
- 迁移流程仍然有效：复制技能树 → `verify-migration.mjs` 零差异 → `register()` 逐个注册

### 路线 B：`registerProvider()` + `resourceBase`（多技能/懒加载）

- 技能含 `scripts/`、`references/` 相对路径引用（如 `brainstorming`、`writing-skills`）
- 技能数量多，需要 progressive disclosure（catalog 只出摘要，正文按需 `get()`）
- `get()` 返回 `resourceBase: { kind: 'directory', path: <skill 目录> }`，模型能定位并执行 skill 自带的脚本
- 实现照抄官方 `dsh-superpowers-preset/lib/skills.js` 结构（`list()` 轻 catalog、`get()` 按需读正文、同步登记 provider 消除竞态）

`dsh-tui-superpowers` 已按路线 B 改造并验证通过；本仓库保留路线 A（带 `resourceBase`）作对照示例。

### 两条路线都不适用

| 场景 | 原因 |
|------|------|
| **含自定义工具/服务/事件监听** | 仅迁移技能定义，无法迁移 Cordis 服务、工具注册、事件总线 |
| **技能热更新** | 改 skills/ 后需 build + 重装；新装热加载，但**升级已加载插件**需重启 TUI（旧模块留在 import 缓存） |

### 事实更正（旧版 README 已被证伪的说法）

- ~~"TUI 去掉了 dsh-base 完整运行时"~~ → `@deepseek-ai/dsh-base` 在 profile `bundles[0]`，core 服务齐全；TUI 只是**默认禁用了 `skill-filesystem` 与 `tool-skill` 两行**
- ~~"`register()` 仅传 `content`，`resourceBase` 丢失"~~ → `SkillRegistration` 类型允许 `resourceBase`；更干净的方案是路线 B 的 `get()` 直接返回 `resourceBase`
- ~~"Core 用 `registerProvider()`，TUI 只能用 `register()`"~~ → 两个入口在 TUI 上**都存在**，是同一 registry 的两套入口
- ~~"Preset 层遮蔽 Host 层（整体失效）"~~ → 仅**同名**技能时最近层条目胜出，不是整个 Host 层失效

保留有效的踩坑记录：pnpm 审批、`allowBuilds`、`ERR_PNPM_NO_AGENT_SKILLS_DIR`、行尾陷阱。

---

## 📄 许可证

MIT License — 见 [LICENSE](LICENSE)。

- **GitHub**: https://github.com/Jensenwgd/dsh-tui-skill-porter
- **dsh-TUI 官方**: https://github.com/ccch1mneyyy/dsh-TUI
- **插件准入指南**: https://github.com/ccch1mneyyy/dsh-TUI/blob/main/tui-profile/docs/plugin-admission-and-development.md
- **技能接缝文档**: https://github.com/ccch1mneyyy/dsh-TUI/blob/main/docs/plugins.md