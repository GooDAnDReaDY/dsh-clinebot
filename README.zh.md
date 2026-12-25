# 📦 @goodandready/dsh-clinebot

<div align="center">

<h3>适用于 DeepSeek Harness 的 ClineBot / ClinePass 原生模型提供商伴侣插件</h3>

<p><b>0.6.58</b> 是正确性与安全加固版本：设置写入改为串行化，避免丢失更新并防止账户操作冻结 <code>contextWindow</code>；空套餐响应不再清空模型目录；修复流式故障转移、tool-result 图片与多模态预算；客户端不再触发额度 429 或泄漏轮询；发布工具现在真正校验客户端包漂移、包大小预算与镜像净化。DSH 0.2.1/0.2.2/0.2.3 与 0.3.0 支持保持不变。</p>

<p align="center">
  <a href="https://www.npmjs.com/package/@goodandready/dsh-clinebot"><img src="https://img.shields.io/npm/v/@goodandready/dsh-clinebot.svg?style=for-the-badge&color=6366f1&labelColor=1e1b4b" alt="npm version"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/GooDAnDReaDY/dsh-clinebot.svg?style=for-the-badge&color=10b981&labelColor=064e3b" alt="license"></a>
  <a href="https://github.com/topics/dsh-plugin"><img src="https://img.shields.io/badge/DSH-Plugin-8b5cf6.svg?style=for-the-badge&labelColor=2e1065" alt="DSH Plugin"></a>
  <a href="https://nodejs.org"><img src="https://img.shields.io/badge/Node-22%2B-f59e0b.svg?style=for-the-badge&labelColor=451a03" alt="Node version"></a>
</p>

<!-- 作者所有项目展示页面链接 -->
<p align="center">
  <a href="https://goodandready.app/"><img src="https://img.shields.io/badge/作者所有开源项目-goodandready.app-ff4500.svg?style=for-the-badge&logo=rocket&logoColor=white&labelColor=1a1a2e" alt="所有项目"></a>
</p>

<p align="center">
  <a href="README.md"><b>🇬🇧 English</b></a> •
  <a href="README.ru.md"><b>🇷🇺 Русский</b></a> •
  <a href="README.zh.md"><b>🇨🇳 中文说明</b></a>
</p>

<table align="center">
  <tr>
    <td align="center">
      ⭐ <strong>如果您喜欢这个插件，请在 GitHub 上为它点亮 Star</strong> — 这能让我知道插件对您有用，并鼓励我继续开发和维护它。
      <br><br>
      🐛 <strong>如果您发现 Bug 或希望增加功能</strong>，请使用任意语言在 GitHub 上提交 Issue — 我会评估您的建议，并在后续版本中实现有价值的改进。
    </td>
  </tr>
</table>

</div>

---

## ⚡ 概述与解决的核心痛点

**ClinePass** (`https://cline.bot`) 是一项高性价比订阅服务，为开发者提供主流开源代码模型与推理模型 2–5 倍的高并发调用限额，统一通过 OpenAI 兼容接口 (`https://api.cline.bot/api/v1`) 提供服务。

在将 ClinePass 接入 DeepSeek Harness (DSH) 时存在以下挑战：
1. **缺失 `/v1/models` 接口**：`api.cline.bot` 的 `GET /v1/models` 会直接返回 `404 Not Found`，导致动态模型同步失败或模型列表为空。
2. **专属模型前缀**：所有模型 ID 均需前缀 `cline-pass/`（如 `cline-pass/deepseek-v4.1-flash`, `cline-pass/kimi-k3`）。
3. **用量额度监控**：5 小时滑动窗口与每周限额需要清晰直观的可视化进度监控。
4. **安全凭据隔离**：禁止在明文配置中直接填写密钥。

**`@goodandready/dsh-clinebot`** 完美解决以上痛点：
* 🚀 **应用内一键更新**：直接在 DSH 界面检查并升级插件，或通过受保护的 `/dsh-clinebot/update` 进行本地安全更新。
* ⚡ **SWR 配额与健康状态缓存**：状态查询毫秒级响应（<2ms），并在后台静默更新，不阻塞前端渲染。
* 🔀 **智能配额故障转移 (Smart Failover)**：在流式请求遇到 HTTP 429 或配额耗尽时自动轮换多账号（具备 30 秒防风暴保护；当前失败请求不自动重试，后续对话请求无缝使用下一个账号）。
* 🖥️ **插件配置页**：打开已安装的 ClineBot，进入配置。页面包含凭据名、模型、配额和账号，不单独占用侧边栏。
* 🔄 **订阅模型动态同步**：从 `GET /api/v1/users/me/plan` 获取套餐模型，再与 `GET /api/v1/ai/cline/recommended-models`、`GET /api/v1/ai/cline/models` 交叉校验真实上下文、输出上限、视觉与推理能力。DSH 只注册当前套餐模型；API 不可用时内置目录作为 fallback，输出预算按窗口限制以保证 compaction 始终可容纳。
* ⚠️ **额度耗尽实时预警**：当 5 小时滑动窗口达到 80%（警告黄色）和 95%（即将耗尽红色）时展示醒目预警横幅与重置倒计时。
* 📈 **会话统计与指标看板**：实时监控进程启动后经由 ClineBot 提供商发出的真实 DSH 对话请求、Prompt/Completion Token 消耗、流式延迟及错误统计。
* 📊 **实时用量仪表盘**：调用官方 `GET /users/me/plan/usage-limits` API，实时渲染 5 小时与每周额度进度条及重置倒计时。
* 🔑 **界面直存密钥**：在 UI 中直接粘贴 API 密钥，通过 `ctx.credentials.set()` 自动安全保存至 `~/.dsh/.credentials.yaml`。
* 🎯 **模型选择器管理**：支持勾选开启/关闭特定模型在聊天选择器中的显示。
* 💬 **聊天斜杠指令 `/cline`**：在任意聊天框快速查询当前配额、预警横幅、会话指标统计、网络延迟与活跃模型。

---

## 🏛️ 架构设计

```mermaid
graph LR
    subgraph UI [DSH Web 前端界面]
        Page["独立配置页 (设置 -> ClineBot)"]
        QuotaBar["5小时与每周额度进度条 + 额度预警横幅"]
        KeyInput["API 密钥直填与安全保存"]
        ModelPick["模型动态同步与选择器管控"]
        StatsCard["会话指标监控看板"]
    end

    subgraph PluginHost [dsh-clinebot 宿主运行环境]
        HttpEndpoints["API 路由: /dsh-clinebot/*"]
        ClientCore["lib/cline-client.js"]
        ModelCatalog["lib/models.js (内置精选 + 动态订阅解析)"]
        SlashCmd["斜杠指令: /cline"]
    end

    subgraph DSHCore [DSH 核心系统服务]
        Credentials["凭据存储服务 (~/.dsh/.credentials.yaml)"]
    end

    subgraph Upstream [Cline 官方云端]
        ClinePass["api.cline.bot/api/v1/chat/completions"]
        ClineQuota["api.cline.bot/api/v1/users/me/plan/usage-limits"]
        ClinePlan["api.cline.bot/api/v1/users/me/plan"]
    end

    Page -->|GET /status & /usage| HttpEndpoints
    KeyInput -->|POST /save-key| HttpEndpoints
    ModelPick -->|POST /models/sync| HttpEndpoints
    HttpEndpoints --> Credentials
    HttpEndpoints --> ClientCore
    ClientCore --> ModelCatalog
    ClientCore -->|模型对话| ClinePass
    ClientCore -->|额度查询| ClineQuota
    ClientCore -->|套餐信息| ClinePlan
```

---

## ✨ 核心模块与功能

* **`lib/models.js` / `lib/model-capacity.js` / `lib/model-catalog.js`**：管理动态订阅模型目录与内置精选模板（提供完整的 `Off` / `Low` / `Medium` / `High` / `Max` 思考强度映射、上下文容量、自定义模型支持）以及套餐模型动态解析器（`parsePlanIncludedModels`, `getAllModels`, `getDynamicModels`）。capacity 模块保存 ClinePass 容量表并按窗口约束输出；catalog 模块按 id 最后一段合并 `clinePass` feed 与 `/ai/cline/models`。
* **`lib/adapter-messages.js`**：tool-result 图片通过后续 user 消息转发（OpenAI 兼容网关不接受 `tool` 消息内的 image parts）；无法解析的附件保留可见 placeholder。
* **价格与模型**：模型行中的 **Ping** 调用 `POST /models/probe` 并显示 TTFT；**应用可见模型** 通过 `POST /models/visible` 保存可见模型和套餐过滤。新模型缺少价格时可通过 `priceAutoSync` 开关自动从 models.dev 获取公开价格；关闭后仍可使用手动同步。
* **按模型高级设置**：模型行编辑器现在可设置图像输入、temperature、top_p 与 stop 序列。值保存在 `modelContextOverrides` / `customModels` 中，套餐同步不会覆盖；仅当 DSH 未提供对应值时作为请求默认值，留空即清除。
* **`lib/cline-client.js`**：
  * `fetchUsageLimits`：高效并发轮询 `GET /users/me/plan/usage-limits`、`GET /users/me/plan` 与 `GET /users/me` 并进行内存缓存。
  * `sessionStats` / `recordSessionRequest`：内存级会话度量记录器（请求次数、Token 估算、延迟、时间戳）。
  * `saveCredentialKey`：将密钥安全写入 `~/.dsh/.credentials.yaml`。
  * `smokeChat`：毫秒级网络探活与非流式延迟测试，并记录会话指标。
* **`lib/index.js`**：Cordis 插件主生命周期服务，注册后端 REST API 路由（含 `/dsh-clinebot/models/sync`）、额度预警计算与 `/cline` 聊天斜杠指令。
* **`lib/client.js`**：原生 `settings.section` 设置分区（order 30）、侧边栏底部额度指示器、配额/分析面板（`main`，支持模态回退）以及输入框会话费用徽标。

---

## 环境要求

- **DSH** `>=0.2.1-rc.2 <0.2.2-0 || >=0.2.2-rc.0 <0.2.3-0 || >=0.2.3-alpha.0 <0.2.4-0 || >=0.3.0-alpha.1 <0.4.0-0 || >=0.4.0-alpha.0 <0.5.0-0`（包含 `0.2.1`、`0.2.2`、`0.2.3` 系列与 `0.3.0` 内核）。
- **Node.js** 22+（DSH 0.2.3-alpha.2 本身需要 Node 24.22.3+）。
- **ClinePass 订阅与 API Key**。ClineBot 直接注册到 `ctx.llm`，没有 transport 切换或 loopback 代理。

## 📦 快速安装

在 DeepSeek Harness Web 配置中安装：

```bash
dsh plugin --profile web add @goodandready/dsh-clinebot
```

重启 DeepSeek Harness 实例并刷新浏览器页面。

---

## 💬 聊天斜杠指令 `/cline`

在任何聊天会话中输入 `/cline` 即可即时检查配额、预警状态与会话指标：

```text
### 🤖 ClinePass Status (ClinePass)
* 响应延迟: ✅ 210 ms
* 活跃密钥: CLINEBOT_API_KEY (credentials)
* 默认模型: `cline-pass/deepseek-v4.1-flash`

⏱ 5 小时窗口: [████░░░░░░] 42% (重置时间: 18:00)
📅 每周窗口:   [██████░░░░] 60% (重置时间: 09月08日)
* 绑定账号: `developer@example.com`

📈 当前会话统计:
* 请求次数: 14 次
* Token 估算: ~8,450 (Prompt: 6,100 | Completion: 2,350)
* 最近延迟: 210 ms
```

---

## ⚙️ 配置项参考 (DSH 设置与 Web UI)

在 DeepSeek Harness 0.2.x 与 0.3.x（本插件支持 `>=0.2.1-rc.2 <0.2.2-0 || >=0.2.2-rc.0 <0.2.3-0 || >=0.2.3-alpha.0 <0.2.4-0 || >=0.3.0-alpha.1 <0.4.0-0 || >=0.4.0-alpha.0 <0.5.0-0`）中，各项配置通过 Web UI 或 `PUT /dsh-clinebot/config` 原生管理，密钥安全存储于 DSH Credentials 凭据中心 (`~/.dsh/.credentials.yaml`)。

```yaml
dsh-clinebot:
  enabled: true
  baseUrl: https://api.cline.bot/api/v1
  apiKeyEnv: CLINEBOT_API_KEY
  defaultModel: your-default-model
  disabledModels: []
  customModels: []
  modelReasoningDefaults:
    your-reasoning-model: high
  modelContextOverrides:
    - modelId: cline-pass/kimi-k3
      contextLength: 1000000
      maxTokens: 65536
      input: [text, image]
      temperature: 0.2
      topP: 0.9
      stop: ["END"]
  statsPath: ~/.dsh/clinebot-stats.json
  statsRetentionDays: 95
  dailyBudgetUsd: 0
  monthlyBudgetUsd: 0
  timeoutMs: 15000
  retryMaxRetries: 3
  smokeTimeoutMs: 25000
  streamIdleTimeoutMs: 30000
  accounts:
    - label: Team Key
      apiKeyEnv: CLINEBOT_API_KEY_2
```

### 配置参数说明

| 参数项 | 类型 | 默认值 | 说明 |
|:---|:---|:---|:---|
| `enabled` | `boolean` | `true` | 是否在 DSH 中启用 ClineBot 桥接插件 |
| `baseUrl` | `string` | `"https://api.cline.bot/api/v1"` | ClinePass OpenAI 兼容接口地址 |
| `apiKeyEnv` | `string` | `"CLINEBOT_API_KEY"` | 凭据管理系统中的密钥名称 |
| `defaultModel` | `string` | `"cline-pass/deepseek-v4.1-flash"` | 默认选中的模型 ID（用于对话及探活） |
| `disabledModels` | `array` | `[]` | 在选择器中隐藏的模型 ID 列表（新订阅模型默认自动启用） |
| `customModels` | `array` | `[]` | 用户自定义网关模型 (`[{ id, name, contextLength, maxTokens, category, isReasoning, input }]`) |
| `modelReasoningDefaults` | `object` | `{}` | 各模型默认思考强度配置 (`low`, `medium`, `high`, `max`) |
| `modelContextOverrides` | `array` | `[]` | 按模型的上下文、模态与采样覆盖 (`[{ modelId, contextLength, maxTokens, input, temperature, topP, stop }]`)；DSH 没有 `top_p` 选项，因此 `topP` 是插件级请求默认值 |
| `statsPath` | `string` | `"~/.dsh/clinebot-stats.json"` | 本地持久化 Token 用量统计文件路径 |
| `statsRetentionDays` | `number` | `95` | 日/小时/会话遥测保留天数；0 表示永久保留 |
| `dailyBudgetUsd` | `number` | `0` | 可选的每日估算花费上限；0 表示关闭 |
| `monthlyBudgetUsd` | `number` | `0` | 可选的每月估算花费上限；0 表示关闭 |
| `accounts` | `array` | `[]` | 额外轮转账号池 (`[{ label, apiKeyEnv }]`) |
| `activeAccount` | `string` | `""` | 手动指定的主账号（为空时自动按最低配额消耗优先路由） |
| `timeoutMs` | `number` | `15000` | HTTP 请求探测超时时间（毫秒） |
| `retryMaxRetries` | `number` | `3` | 模型请求失败后的自动重试次数（0 表示不重试），适用于限流与传输类失败 |
| `smokeTimeoutMs` | `number` | `25000` | 探活测试超时时间（毫秒） |
| `streamIdleTimeoutMs` | `number` | `30000` | SSE 流式输出块间空闲超时时间（毫秒） |
| `enabledModels` | `array` | *(已废弃)* | 仅在 public config 中只读提供，`PUT /config` 时禁止写入并请使用 `disabledModels` |
| `dynamicModels` | `array` | `[]` | 从官方套餐中自动同步的动态模型列表 |

---

## 🌐 HTTP API 接口说明

所有接口挂载于 `/dsh-clinebot/*` 路径，并受到跨站请求防护（仅放行同源或环回请求）。管理接口限制请求体上限 256 KiB：

### 管理与控制接口（上限 256 KiB）
* `GET /dsh-clinebot/status` — 服务运行状态，包括健康探活、当前凭据名称、配额限制及会话统计。
* `GET /dsh-clinebot/config` — 诊断接口，安全获取脱敏后的公共配置（不含敏感密钥）。
* `PUT /dsh-clinebot/config` — 更新配置项（严格校验模式，未知字段与已废弃的 `enabledModels` 返回 `400`）。自定义模型通过此处的 `customModels` 管理，没有单独的自定义模型路由。
* `POST /dsh-clinebot/save-key` — 将 API 密钥安全写入 DSH 凭据服务。
* `POST /dsh-clinebot/key/verify` — 实时验证 API 密钥有效性，返回绑定邮箱及套餐名称。
* `POST /dsh-clinebot/smoke` — 发起快速探测并返回 TTFT。
* `GET /dsh-clinebot/usage` — 当前活动账号的滚动配额窗口。
* `GET /dsh-clinebot/accounts/usage` — 账号池中所有账号的实时配额。
* `GET /dsh-clinebot/accounts/history` — 事件环形缓冲区中的冷却、恢复与路由决策记录。
* `POST /dsh-clinebot/accounts` — 添加多账号备用凭据。
* `POST` / `DELETE /dsh-clinebot/accounts/delete` — 删除账号（具备原子化凭据保护）。
* `POST /dsh-clinebot/accounts/active` — 指定活动账号（为空时自动启用最低用量优先路由）。
* `POST /dsh-clinebot/accounts/rename` — 重命名账号，不触碰密钥。
* `POST /dsh-clinebot/accounts/key/clear` — 删除账号密钥但保留账号池记录。
* `GET /dsh-clinebot/keys/discovered` — 本地发现的 Cline 密钥，已脱敏并以不透明 id 标识。
* `POST /dsh-clinebot/keys/discovered/import` — 按 id 在服务端导入发现的密钥，密钥不会进入浏览器。
* `POST /dsh-clinebot/models/sync` — 手动同步官方套餐动态模型列表。
* `POST /dsh-clinebot/models/toggle` — 批量切换模型可用性（更新 `disabledModels` 并保留 Volatile 引用）。
* `POST /dsh-clinebot/models/context` — 设置上下文窗口、最大输出 Token、输入模态（`input`）与采样默认值（`temperature`、`topP`、`stop`），恢复默认或厂商上限，批量应用。重置使用同一路由并传入 `reset: true`，不存在 `DELETE` 变体。
* `POST /dsh-clinebot/models/visible` — 指定在 DSH 模型选择器中显示的确切模型集合（`visibleModels`）。
* `POST /dsh-clinebot/models/probe` — 测量单个模型的 TTFT。
* `GET /dsh-clinebot/stats` — 持久化的请求与 Token 统计。
* `GET /dsh-clinebot/stats/session?sessionId=...` — 单个 DSH 会话的 ClineBot 专属聚合数据。
* `POST /dsh-clinebot/stats/reset` — 重置会话与 Token 消耗统计。
* `GET /dsh-clinebot/stats/export` — 导出 CSV，或使用 `format=json`（`detailed=1` 增加列）导出 JSON。
* `GET /dsh-clinebot/analytics` — 按天、小时、模型、账号与会话聚合；支持 `errorsOnly=1` 与日期区间。
* `GET /dsh-clinebot/prices` — 供输入框与分析使用的价格表。
* `POST /dsh-clinebot/prices/sync` — 下载公开价格目录（白名单 https 来源，手动处理重定向）。
* `GET`, `HEAD` / `POST /dsh-clinebot/update` — `GET`/`HEAD` 返回更新状态；`POST` 启动精确版本的后台安装，含进程组清理与配置锁。

`/dsh-clinebot/register`、`/dsh-clinebot/unregister`、`/dsh-clinebot/v1/chat/completions` 与 `/dsh-clinebot/v1/models` 这些路由并不存在。对话通过原生 `ctx.llm` 适配器完成，不经过 HTTP 代理。

---

## 🧪 测试

运行自动化测试套件：

```bash
npm test
```

---

## 📄 许可证

MIT © [GooDAnDReaDY](https://github.com/GooDAnDReaDY)
