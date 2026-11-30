# dsh-tui-plugin-dev

> **dsh-TUI Plugin Development Guide** — Complete guide for creating, migrating, debugging, and publishing dsh-TUI plugins.

**dsh-TUI 插件开发全生命周期指南** — 创建、迁移、调试、测试、发布、维护全覆盖。

---

## ✨ 为什么需要这个 skill

### dsh-TUI 的困境

dsh-TUI 为了极致的终端体验和性能，**去掉了 `dsh-base` 完整运行时**，导致：

| 问题 | 根源 |
|------|------|
| **Core DSH 插件不能用** | TUI 没有 `ctx.agents`/`ctx.tools`/`ctx.llm` 等 core 服务 |
| **官方插件生态断层** | 几百个 Core 插件（superpowers、remote、context...）无法直接用 |
| **技能注册机制完全不同** | Core 用 `registerProvider()`，TUI 用 `registry.register()` |
| **Preset 层遮蔽 Host 层** | 用户级技能目录无效，插件技能也受影响 |

**结果：想用 Core DSH 的成熟技能/插件，在 TUI 里得重新适配。**

---

### 这个 skill 解决什么问题

**把 Core DSH 的技能/插件迁移到 TUI 的方法论工具化。**

装上这个 skill，你可以：

| 场景 | 用法 |
|------|------|
| **迁移 Core DSH 技能到 TUI** | `/dsh-tui-plugin-dev` → 给出迁移步骤、API 对照、避坑清单 |
| **在 TUI 创建全新插件** | `/dsh-tui-plugin-dev` → 给出标准结构、配置模板、注册代码 |
| **调试插件不加载** | `/dsh-tui-plugin-dev` → 给出调试清单、验证命令、常见报错对照 |
| **发布插件** | `/dsh-tui-plugin-dev` → 给出预发布清单、版本管理、CI/CD 配置 |

---

## 🚀 快速开始

### 安装

```bash
# 从 GitHub 直接安装（推荐）
dsh plugin --profile dsh-tui add https://github.com/Jensenwgd/dsh-tui-plugin-dev.git

# 或从本地安装
dsh plugin --profile dsh-tui add "file:~/path/to/dsh-tui-plugin-dev"
```

### 重启 TUI 并验证

```bash
dsh-tui
```

进会话后：

```bash
/skill          # 应该看到 dsh-tui-plugin-dev 技能
/dsh-tui-plugin-dev  # 查看插件开发指南
```

---

## 🧪 测试环境

| 组件 | 版本 |
|------|------|
| **dsh-TUI** | `0.20.2` |
| **DSH Core** | `0.2.2-rc.5` |

> 迁移 superpowers v7.0.2 全流程验证通过，15 个技能逐字节与源一致。

---

装好后，`dsh-tui-plugin-dev` skill 即可在 TUI 会话中正常使用，例如：

```
你：「用 dsh-tui-plugin-dev skill 帮我创建一个新插件」
模型：[给出标准结构、配置模板、注册代码模板]

你：「用 dsh-tui-plugin-dev skill 帮我把 Core DSH 最新的 superpowers 迁移到 TUI」
模型：[给出迁移清单、API 对照表、避坑指南]

你：「用 dsh-tui-plugin-dev skill 帮我调试插件为什么不加载」
模型：[给出调试清单、验证命令、常见报错对照表]
```

### 实际产物：TUI 版 Superpowers

上面第二个例子不是假想——**我们真的用这个方法把 Core DSH 的 `superpowers` v7.0.2 迁移到了 TUI**，产物就是：

**[dsh-tui-superpowers](https://github.com/Jensenwgd/dsh-tui-superpowers)** — 15 个纯 superpowers 技能（brainstorming、TDD、systematic-debugging、writing-plans、code review 等），从 obra/superpowers v7.0.2 移植。

**想直接用？** 一条命令：

```bash
dsh plugin --profile dsh-tui add https://github.com/Jensenwgd/dsh-tui-superpowers.git
```

重启 TUI 后 `/skill` 即可看到 15 个技能。这就是这个 skill 指导迁移出来的成品——你可以照搬这个路径，迁移你想要的任何 Core DSH 技能。

---

## 📋 核心内容

| 章节 | 内容 |
|------|------|
| **创建插件** | 标准结构、package.json、cordis.patch.yml、tsconfig.json、src/index.ts 模板 |
| **迁移指南** | Core DSH → TUI 关键差异对照、迁移步骤、避坑清单 |
| **调试指南** | 验证命令、调试清单、常见报错对照表 |
| **测试指南** | 本地开发工作流、自动化构建脚本 |
| **发布指南** | 预发布清单、版本管理、CI/CD 配置 |
| **维护指南** | 技能更新、依赖升级、常见问题 |

---

## 🔑 核心差异速查

| Core DSH | dsh-TUI |
|----------|---------|
| `ctx.skills.registerProvider({ list, get })` | `ctx.get('skills')?.register?.({...})` |
| 动态 Provider | 静态直接注册 |
| Host skill-filesystem 生效 | 被 Preset 层遮蔽 |

---

## 🚀 快速开始：创建新插件

```bash
# 1. 从模板创建
git clone https://github.com/dsh-tui-ecosystem/plugin-template my-plugin
cd my-plugin

# 2. 修改 package.json、dsh-plugin.json、cordis.patch.yml 中的名称

# 3. 安装依赖并构建
pnpm install
pnpm build

# 4. 本地安装测试
dsh plugin --profile dsh-tui add "file:../my-plugin"
dsh-tui
```

---

## 📋 迁移 Core DSH 插件到 TUI 核心差异

| Core DSH | dsh-TUI | 操作 |
|----------|---------|------|
| `ctx.skills.registerProvider({ list, get })` | `ctx.get('skills')?.register?.({...})` | 替换 Provider 为直接注册 |
| `skill-filesystem` 在 Host 层 | 被 Preset 遮蔽 | 使用插件自带 `skills/` 目录 |
| `ctx.skills` Host 层 | 被 Preset 遮蔽 | 在插件 `apply()` 中注册 |
| 动态 `list()`/`get()` | 静态 `register()` | 启动时预加载所有技能 |

---

## 📋 迁移检查清单

- [ ] `package.json` name/entry/exports 正确
- [ ] `cordis.patch.yml` 插入正确
- [ ] `dsh-plugin.json` id/entry/apiVersion 正确
- [ ] `tsconfig.json` outDir: "lib" (不是 lib/types)
- [ ] `package.json` files 包含 "skills"
- [ ] `pnpm build` 成功产出 `lib/index.js`
- [ ] `dsh plugin --profile dsh-tui add file:../my-plugin` 安装成功
- [ ] 重启 TUI 后 `/skill` 能看到技能
- [ ] `/skill-name` 直接调用生效

---

## 📦 本地开发

```bash
# 克隆仓库
git clone https://github.com/Jensenwgd/dsh-tui-plugin-dev.git
cd dsh-tui-plugin-dev

# 安装依赖
pnpm install

# 构建
pnpm build

# 本地安装到 dsh-tui
dsh plugin --profile dsh-tui add "file:../dsh-tui-plugin-dev"

# 重启 TUI 验证
dsh-tui
/skill  # 应该看到 dsh-tui-plugin-dev
/dsh-tui-plugin-dev  # 测试触发
```

### 卸载

```bash
# 从 profile 卸载（先卸载，再删本地源码）
dsh plugin --profile dsh-tui remove dsh-tui-plugin-dev

# 可选：删除本地源码目录
rm -rf dsh-tui-plugin-dev
```

---

## 📋 发布清单

- [ ] `pnpm build` 成功
- [ ] `node scripts/check-manifest.mjs` 通过
- [ ] 版本号更新 (`package.json` + `dsh-plugin.json`)
- [ ] `git tag v0.x.x && git push origin main --tags`
- [ ] CI/CD 自动发布到 npm

---

## ⚠️ 局限性与适用范围

本方法论及 `dsh-tui-plugin-dev` 仅适用于 **纯文档型技能的静态迁移**。

### ✅ 适用场景

- 纯文档型技能（如 superpowers 的 15 个 skill）
- 纯 Markdown 内容、无运行时依赖的技能
- 纯静态技能定义、无运行时动态行为

### ❌ 不适用场景

| 场景 | 原因 |
|------|------|
| **含 `scripts/`、`references/` 相对路径引用** | TUI `register()` 仅传 `content`，`resourceBase` 丢失，相对路径失效 |
| **含自定义工具/服务/事件监听** | 仅迁移技能定义，无法迁移 Cordis 服务、工具注册、事件总线 |
| **动态技能发现/加载** | TUI `register()` 为静态预注册，无 `list()`/`get()` 动态发现 |
| **`resourceBase` 相对路径资源** | `register()` 仅传 `content`，丢失 `resourceBase`，相对路径失效 |
| **动态 `whenToUse` / 运行时技能过滤** | 静态注册，`whenToUse` 仅为静态字符串 |
| **自定义 Cordis 服务/工具/事件** | 仅迁移技能定义，无法迁移服务注册、工具定义、事件订阅 |
| **技能热更新** | 需重新 build + 重装 + 重启 TUI，无热重载 |

### 核心差异对比

| 特性 | Core DSH (`registerProvider`) | dsh-TUI (`registry.register`) |
|------|-------------------------------|-------------------------------|
| 注册方式 | 动态 Provider (`list`/`get`) | 静态直接注册 |
| `resourceBase` | 支持 | 不支持 |
| 动态发现 | 支持 (`list`/`get`) | 不支持 |
| 相对路径资源 | 支持 (`resourceBase`) | 不支持 |
| 热更新 | 支持 | 不支持（需重装重启） |

> **结论**：本方法仅适用于「纯文档型技能的静态搬运」。若原插件包含脚本、相对路径资源、自定义服务/工具、动态发现等，**需编写完整的 TUI 原生插件**（编写 Cordis 服务、注册工具、处理资源解析等），不能仅用本迁移方法。

---

## 📄 许可证

- **GitHub**: https://github.com/Jensenwgd/dsh-tui-plugin-dev
- **dsh-TUI 官方**: https://github.com/ccch1mneyyy/dsh-TUI
- **插件准入指南**: https://github.com/ccch1mneyyy/dsh-TUI/blob/main/tui-profile/docs/plugin-admission-and-development.md
- **技能接缝文档**: https://github.com/ccch1mneyyy/dsh-TUI/blob/main/docs/plugins.md