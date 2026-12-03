# dsh-skill-porter

> **把任意 skill 打包成 DSH 插件。**

本指南把**不是 DSH 插件规范的 skill**（你自己创建的，或其他 ecosystem 的）打包成 DSH 插件，从而在 DSH 体系中使用。

**当前已在 DSH host 上验证通过；其他 host 未测，欢迎反馈。**

**前提判断：**
- 如果目标 skill 已经是 DSH 插件（自带 `dsh-plugin.json`、`cordis.patch.yml`），直接 `dsh plugin add` 安装即可，**不需要** skill porter。
- 如果目标 skill 只是一组 `SKILL.md` + 文件，不符合 DSH 插件规范，才需要 skill porter 把它打包成可安装的 DSH 插件。

---

## ✨ 为什么需要这个 skill

DSH 体系的技能默认不会自动发现外部 skill 目录。一个 skill 要在 DSH host 中可用，必须以插件形式显式注册到 registry：

| 问题 | 根源 |
|------|------|
| **技能不自动出现** | DSH host 默认不扫描 `~/.dsh/skills`、`~/.agents/skills`、项目 `.agents/skills` 等目录 |
| **Core 插件不能直接用** | Core 插件靠自动发现 + provider；非插件规范的 skill 缺少 `apply()` 注册入口 |
| **注册入口辨析** | `registerProvider()` 与 `register()` 在 DSH host 上**都存在**（同一 registry 的两个入口），区别在正文加载策略 |
| **Preset 层遮蔽 Host 层** | 同名技能时 preset 层条目胜出；用户级技能目录若与插件技能重名会被遮蔽 |

**结果：不是 DSH 插件规范的 skill，在 DSH host 里必须重新打包成插件才能用。** 这是 skill porter 解决的问题。

---

### 这个 skill 解决什么问题

**把任意 skill 打包成 DSH 插件的方法论工具化。**

装上这个 skill，你可以：

| 场景 | 用法 |
|------|------|
| **把非 DSH 插件的 skill 打包成 DSH 插件** | `/dsh-skill-porter` → 给出打包步骤、API 对照、避坑清单 |
| **把已有 skill 注册成 DSH 插件** | `/dsh-skill-porter` → 技能目录 → 插件结构 → 注册验证 |
| **调试插件不加载** | `/dsh-skill-porter` → 给出调试清单、验证命令、常见报错对照 |
| **发布插件** | `/dsh-skill-porter` → 给出预发布清单、版本管理、CI/CD 配置 |

---

## 🚀 快速开始

### 安装

```bash
# 从 GitHub 直接安装（推荐）
dsh plugin --profile <你的-profile> add https://github.com/Jensenwgd/dsh-skill-porter.git

# 或从本地安装
dsh plugin --profile <你的-profile> add "file:~/path/to/dsh-skill-porter"
```

> **⚙️ 前提：`<你的-profile>` 必须能展示 skill。** skill 是在 host 的 `ctx.skills` 注册表里可见的，而注册表由正在 boot 的 profile 承载。一个只有 `dsh-base`、**没装 TUI app、也没配 LLM provider** 的 profile，没有任何界面能列出 skill，`--help`/`headless` 还会因缺 LLM 长时间挂起。用你平时 `dsh <app>` 实际在用的那个 profile（例如 `dsh-tui` 类含 TUI + LLM 的）。装完若 `/skills` 里没有，先查这个前提，再查本文「看不见 skill 的真正排查顺序」。

> **Windows 提示**：`dsh plugin add` 的依赖安装委托给 **pnpm**（host 启动器也会检测 pnpm 是否可用，缺失时提示 `npm install -g pnpm`）。在 PowerShell 中本地开发时直接 `pnpm install` 即可，**不要**用会拉起 WSL 的裸 `bash` 调用（Git Bash 需全路径 `& "C:\Program Files\Git\bin\bash.exe" -c '...'`）。

## ℹ️ pnpm 审批：可选，且**不影响本插件注册**

从 GitHub 源安装时 pnpm 12 会把含 `skills` 的包放进「待批准」列表，并弹 `Agent skills awaiting approval ... Run "pnpm approve"`。**这是 pnpm 自己那套「把技能物化到 `.agents/skills`」的机制，与 DSH 是否注册本 skill 无关**——DSH 的 skill 由插件 `apply()` 直接注册，不走 pnpm 的 agent-skills 目录。已验证：撤销批准后插件照常挂载、`apply()` 照常注册。

所以这两条命令**可跑可不跑**；不跑也看得到 skill：

```bash
# 第 1 步：查待批项的确切标识符（git 源安装时 key 是完整 codeload tarball URL，不是裸包名）
pnpm permissions list

# 第 2 步：把 <id> 替换为上一步列出的完整待批条目，双引号内完整复制
pnpm approve "<id>"
```

**一键批准（免手抄 URL）**——把本仓库 `scripts/approve.mjs` 拷到 profile 目录后：

```bash
cd ~/.dsh/profiles/<你的-profile>
node scripts/approve.mjs        # 自动批准所有待批技能，非交互、不弹 TTY
```

> ⚠️ **不要直接写裸包名**：`pnpm approve dsh-skill-porter` 会报 `not awaiting approval`。git 源安装时 pending 条目的 key 是 codeload tarball URL，必须用 `pnpm permissions list` 里复制的完整标识符。
>
> ⚠️ **非交互环境别跑裸 `pnpm approve`**：它会弹 TTY 选择器，无终端时直接报 `IO error: not a terminal`。要跑就按上面带上完整标识符。

> 💡 **看不见 skill 的真正排查顺序**：先确认 host 真能 boot（`dsh --profile <名> --dump-config` 应立即返回；若 `--help`/`headless` 长时间挂起，多半是**该 profile 没装 TUI app 或 LLM provider**，不是插件问题），再确认插件进组合树（dump-config 里有 `# == <插件>`），最后才怀疑注册。DSH 里查 skill 走的是 `ctx.skills` 注册表，不是 pnpm 的 `.agents/skills`。

---

### 安装时出现 `ERR_PNPM_NO_AGENT_SKILLS_DIR` 可忽略

安装输出若抛红色 `There is no agent skill directory to link the approved skills` 并返回 exit code 1，**无需处理**——包本体已写入 `node_modules`，技能也已注册，可直接跑 `node scripts/doctor.mjs` 验证。

这只是 pnpm 试图把技能符号链接到 `.claude/skills`，而 profile 未声明该目录；技能是直接从 profile `node_modules` 通过插件 `apply()` 注册的。

### 若遇 `git-hosted plugins build on install via their prepare script`，加 allowBuilds

pnpm 默认阻断 git-hosted 插件的 `prepare` 脚本，安装会失败并提示 `add the exact key ... under allowBuilds`。在 profile 的 `pnpm-workspace.yaml` 里加允许项即可：

```yaml
allowBuilds:
  dsh-skill-porter: true
```

若换成本地 `file:` 源则不受此限制。

### 开始迁移一个 skill

安装完成后，你手里应该已经有了要打包的 skill（来自 DSH Core、其他 ecosystem 或自己创建的）。把它放进插件的 `skills/` 目录：

```bash
# 示例：把某个 skill 复制进插件
cp -r /path/to/skill/my-skill dsh-skill-porter/skills/my-skill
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

全部通过后，安装到你的 DSH profile，`/skills` 就能看到打包进来的技能：

```bash
dsh plugin --profile <你的-profile> add "file:$(pwd)"
```

### 示例：直接从 GitHub 链接安装一个 skill

如果 skill 源在 GitHub 上，先 clone 到本地，再按上面的步骤打包：

```bash
# 1. 克隆 skill 源仓库
git clone https://github.com/dsh-io/dsh-plugin-skill.git dsh-creating-dsh-plugins
cd dsh-creating-dsh-plugins

# 2. 把 SKILL.md 放进插件的 skills/ 目录（字节一致，不要改内容）
mkdir -p skills/creating-dsh-plugins
cp SKILL.md skills/creating-dsh-plugins/SKILL.md

# 3. 构建插件包（编译 src/ 为 lib/）
pnpm build

# 4. 跑完整的验证
node scripts/verify-migration.mjs --self
node scripts/check-manifest.mjs
node scripts/test-register.mjs
node scripts/doctor.mjs

# 5. 安装到 DSH
dsh plugin --profile <你的-profile> add "file:$(pwd)"
```

全部通过后，安装到你的 DSH profile，`/skills` 就能看到打包进来的技能。

> 本仓库是**单技能 Route A 示例**：`src/index.ts` 只硬编码注册 porter 技能本身，不遍历 `skills/`。本插件自身只带一个技能；如果你要给自己打包的 skill 注册进 DSH host，请复制脚手架并编辑 `apply()`，把 `register()` 挂上你自己的 SKILL.md —— 不只是把文件丢进 `skills/`。
>
> 注意：本仓库本身自带 `references/`，按自己的路由表该走 Route B，但为了做 Route A 的活对照，故意留在 Route A 上（用 `resourceBase` 兜住相对路径）。这不是推荐做法——带 `references/` / `scripts/` 的多技能包请走 Route B。
>


### 重启 host 并验证（新装通常无需重启）

```bash
dsh --profile <你的-profile>
```

> **DSH host 会热加载新装插件**：`dsh plugin add` 完成后正在运行的 host 自动收编，`/skills` 直接可见。需**完全退出 host 再重开**的仅两种情况：对已加载的插件做了 `remove` + `add`（旧模块在 import 缓存里，热加载不会重新 `apply()`）；热加载失败（`/plugin list` 状态异常）时的兜底。

进会话后：

```bash
/skills         # 应该看到 dsh-skill-porter 技能
/dsh-skill-porter  # 查看插件开发指南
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

skill Porter 只做一件事：**把你已经准备好的 skill 目录，打包成 DSH 插件，注册进 host，验证通过后就能在 `/skills` 里看到。**

它**不做** skill 内容方面的任何适配或增强：

- 不修改你 skill 的 `SKILL.md` 正文；
- 不改动 skill 的逻辑、提示词、工具定义；
- 不把 Core 里的特性“移植”到 host 里；
- 不保证被迁移的 skill 在 host 上一定能工作——能不能用，取决于 skill 本身和 host 的兼容性，那是你的事。

Porter 的职责到此为止。你负责 skill 是什么、来自哪里、能不能工作；Porter 负责把它注册成一个 DSH 插件，完事儿。

---

---

## 🧪 测试环境

| 组件 | 版本 |
|------|------|
| **DSH host** | `0.20.2` |
| **DSH Core** | `0.2.2-rc.5` |

> 打包验证通过，技能逐字节与源一致。

---

## 🔍 验证脚本

插件自带 7 个脚本，装好后即可在安装包里直接跑，无需 clone：

| 脚本 | 用途 |
|------|------|
| `verify-migration.mjs <src> <dst>` | 两棵技能树字节级完整性校验（exit 0 = 零差异） |
| `verify-migration.mjs --precheck <src>` | 打包前扫描 host 不友好模式，**只警告不阻塞** |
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

装好后，`dsh-skill-porter` skill 即可在 DSH host 会话中正常使用，例如：

```
你：「用 dsh-skill-porter skill 帮我把 DSH Core 某个 skill 打包成 DSH 插件」
模型：[给出打包清单、API 对照表、避坑指南]

你：「用 dsh-skill-porter skill 把我已有的 skill 注册成 DSH 插件，并验证能不能加载」
模型：[给出注册步骤、验证命令、常见报错对照]

你：「用 dsh-skill-porter skill 帮我调试插件为什么不加载」
模型：[给出调试清单、验证命令、常见报错对照表]
```

---

## 📋 核心内容

| 章节 | 内容 |
|------|------|
| **迁移 skill 到插件** | 技能目录 → 插件结构 → 注册验证 |
| **迁移指南** | DSH Core → DSH host 关键差异对照、打包步骤、避坑清单 |
| **调试指南** | 验证命令、调试清单、常见报错对照表 |
| **测试指南** | 本地开发工作流、自动化构建脚本 |
| **发布指南** | 预发布清单、版本管理、CI/CD 配置 |
| **维护指南** | 技能更新、依赖升级、常见问题 |

---

## 🔑 核心差异速查

| DSH Core | DSH host |
|----------|----------|
| 技能自动发现：`~/.dsh/skills`、项目 `.agents/skills` 等目录扫描 | 自动发现默认关闭（`skill-filesystem`、`tool-skill` 两行被 patch 禁用） |
| `ctx.skills.registerProvider({ list, get })` 与 `ctx.skills.register({...})` | 同两个入口都存在（同一 registry），按技能形态二选一 |
| Provider 行落在调用上下文的 scope 层（preset 挂载 → preset 层） | 插件 `apply()` 在 Host 层挂载 → 全局层，每个会话可见 |

注意：`registerProvider()` **并非 Core 专属**。DSH host 的 `ctx.skills` 同样提供它，且 `SkillRegistration`（`register()` 的入参类型）也允许带 `resourceBase`。真正要选的是**两条路线**：

| | 路线 A：静态 `register()` | 路线 B：`registerProvider()` + `resourceBase` |
|---|---|---|
| 适用 | 纯文档技能，无 `scripts/`/`references/` | 带脚本、相对路径资源、技能数量多 |
| 正文加载 | 启动时全量预载进 catalog | `list()` 只出摘要，`get()` 按需加载 |
| 相对路径 | 不带 `resourceBase`，模型无法定位资源 | `resourceBase: { kind: 'directory', path }` 定位到 skill 目录 |
| 代码量 | 少（读目录循环注册） | 中（照抄官方 preset 的 `skills.js` 结构） |

`dsh-skill-porter` 现走路线 A；保留路线 A 的静态模板作对照示例。

---

## 📋 迁移 DSH Core 插件到 DSH host 核心差异

| DSH Core | DSH host | 操作 |
|----------|----------|------|
| 技能自动发现（`skill-filesystem` + `tool-skill`） | 这两行被 patch 默认禁用 | 在插件 `apply()` 里显式注册技能 |
| `registerProvider({ list, get })` 动态按需 | 同一入口同样存在 | 带资源/多技能选路线 B；纯文档选路线 A |
| `register()` 静态全量预载 | 同一入口同样存在，`SkillRegistration` 允许带 `resourceBase` | 技能少、纯文档时用 |
| 正文全量进 catalog | 按需加载 | 路线 B 下 catalog 只含摘要 |

选择依据：

- 技能带 `scripts/`、`references/` 相对资源，或技能数量多 → **路线 B**（`registerProvider()` + `resourceBase`，照抄官方 preset 的 `skills.js` 结构）
- 纯文档、单技能、要最小改动 → **路线 A**（静态 `register()`，保留作对照）

---

## 📋 迁移检查清单

- [ ] `package.json` name/entry/exports 正确
- [ ] `cordis.patch.yml` 插入正确
- [ ] `dsh-plugin.json` id/entry/apiVersion 正确
- [ ] `tsconfig.json` outDir: "lib" (不是 lib/types)
- [ ] `package.json` files 包含 "skills"
- [ ] `pnpm build` 成功产出 `lib/index.js`
- [ ] `dsh plugin --profile <你的-profile> add file:../my-plugin` 安装成功
- [ ] `/skills` 能看到技能（新装热加载，通常无需重启）
- [ ] `/skill-name` 直接调用生效

---

## 📦 本地开发

```bash
# 克隆仓库
git clone https://github.com/Jensenwgd/dsh-skill-porter.git
cd dsh-skill-porter

# 安装依赖
pnpm install

# 构建 + 一键验证（资产/manifest/布局/无头注册）
pnpm verify

# 本地安装到 host
dsh plugin --profile <你的-profile> add "file:../dsh-skill-porter"

# 重启 host 验证（新装热加载，通常无需重启）
dsh --profile <你的-profile>
/skills  # 应该看到 dsh-skill-porter
/dsh-skill-porter  # 测试触发
```

Windows 一键开发脚本（构建 + 重装 + 验证）：

```powershell
.\dev.ps1              # 默认 profile
.\dev.ps1 -Profile x   # 其他 profile
```

发布包内含 `src/` 与 `tsconfig.json`——不看仓库也能审计源码、就地改技能后 `pnpm build` 重建。包内还含 `tests/`（`run-gates.mjs` 发布门禁）和 `scripts/`（7 个自检脚本），装好后即可在安装包里直接跑，无需 clone：

### 卸载

```bash
# 从 profile 卸载任意已装入的插件（先卸载，再删本地源码）
# <skill-name> 可以是 dsh-skill-porter 本身，也可以是被打包的 skill（如 dsh-at-skill、superpowers）
dsh plugin --profile <你的-profile> remove <skill-name>

# 示例：卸载被打包的 dsh-at-skill
dsh plugin --profile <你的-profile> remove dsh-at-skill

# 可选：删除本地源码目录
rm -rf dsh-at-skill
```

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

本仓库保留路线 A（带 `resourceBase`）作对照示例。

### 两条路线都不适用

| 场景 | 原因 |
|------|------|
| **含自定义工具/服务/事件监听** | 仅迁移技能定义，无法迁移 Cordis 服务、工具注册、事件总线 |
| **技能热更新** | 改 skills/ 后需 build + 重装；新装热加载，但对已加载插件做 `remove` + `add` 需完全退出 host 再重开（旧模块留在 import 缓存） |

---

## 📄 许可证

MIT License — 见 [LICENSE](LICENSE)。

- **GitHub**: https://github.com/Jensenwgd/dsh-skill-porter
- **DSH 主仓库**: https://github.com/ccch1mneyyy/dsh-TUI
- **插件准入指南**: https://github.com/ccch1mneyyy/dsh-TUI/blob/main/tui-profile/docs/plugin-admission-and-development.md
- **技能接缝文档**: https://github.com/ccch1mneyyy/dsh-TUI/blob/main/docs/plugins.md