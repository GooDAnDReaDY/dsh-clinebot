# 📦 @goodandready/dsh-clinebot

<div align="center">

<h3>Native ClineBot / ClinePass Provider Companion for DeepSeek Harness</h3>

<p><b>0.6.58</b> is a correctness and hardening release: serialized settings writes prevent lost updates and stop accounts from freezing <code>contextWindow</code>; empty plan responses no longer wipe the model catalog; streaming failover, tool-result images and multimodal budgets are fixed; the client no longer trips quota throttles or leaks polls; and the release tooling now actually enforces bundle drift, package budgets and mirror sanitization. DSH 0.2.1/0.2.2/0.2.3, 0.3.0 and 0.4.0-alpha.1 lines remain supported.</p>

<p align="center">
  <a href="https://www.npmjs.com/package/@goodandready/dsh-clinebot"><img src="https://img.shields.io/npm/v/@goodandready/dsh-clinebot.svg?style=for-the-badge&color=6366f1&labelColor=1e1b4b" alt="npm version"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/GooDAnDReaDY/dsh-clinebot.svg?style=for-the-badge&color=10b981&labelColor=064e3b" alt="license"></a>
  <a href="https://github.com/topics/dsh-plugin"><img src="https://img.shields.io/badge/DSH-Plugin-8b5cf6.svg?style=for-the-badge&labelColor=2e1065" alt="DSH Plugin"></a>
  <a href="https://nodejs.org"><img src="https://img.shields.io/badge/Node-22%2B-f59e0b.svg?style=for-the-badge&labelColor=451a03" alt="Node version"></a>
</p>

<!-- Author Showcase Link -->
<p align="center">
  <a href="https://goodandready.app/"><img src="https://img.shields.io/badge/All_Author_Projects-goodandready.app-ff4500.svg?style=for-the-badge&logo=rocket&logoColor=white&labelColor=1a1a2e" alt="GoodAndReady Showcase"></a>
</p>

<p align="center">
  <a href="README.md"><b>🇬🇧 English</b></a> •
  <a href="README.ru.md"><b>🇷🇺 Русский</b></a> •
  <a href="README.zh.md"><b>🇨🇳 中文说明</b></a>
</p>

<table align="center">
  <tr>
    <td align="center">
      ⭐ <strong>If you like this plugin, please star it on GitHub</strong> — it shows me that the plugin is useful to you and motivates me to keep developing it.
      <br><br>
      🐛 <strong>If you find a bug or would like to request a feature</strong>, open a GitHub issue in any language — I will review your proposal and implement useful suggestions in a future plugin version.
    </td>
  </tr>
</table>

</div>

---

## ⚡ Overview & The Problem

**ClinePass** (`https://cline.bot`) is a subscription service providing developers with 2–5x higher rate limits across premier open-weights coding and reasoning models through a single OpenAI-compatible endpoint (`https://api.cline.bot/api/v1`).

Integrating ClinePass into DeepSeek Harness (DSH) natively poses key challenges:
1. **No `/v1/models` Discovery**: `GET /v1/models` on `api.cline.bot` returns `404 Not Found`. Dynamic discovery fails silently or leaves the provider with 0 models.
2. **Model Identifier Formats**: Models require the specific prefix `cline-pass/` (e.g. `cline-pass/deepseek-v4.1-flash`, `cline-pass/kimi-k3`).
3. **Quota Tracking**: Rolling 5-hour and weekly limits need clear in-browser visualization.
4. **Credential Security**: Storing API keys directly in plain settings is insecure.

**`@goodandready/dsh-clinebot`** provides a complete solution:
* 🚀 **One-Click In-App Updater**: Upgrade `@goodandready/dsh-clinebot` directly from the DSH UI or trigger secure loopback updates via `/dsh-clinebot/update`.
* ⚡ **SWR Quota & Health Caching**: Instantaneous response time (<2ms) on status queries with background revalidation.
* 🔀 **Smart Quota-Aware Failover**: Automatic multi-account rotation on stream HTTP 429 and exhausted quota (with 30s storm protection; current request is not retried, subsequent chat requests use the next available account).
* 🖥️ **Plugin configuration page**: Open the installed ClineBot plugin and choose configure. The page shows the credential name, models, quota, and accounts. It is not a separate sidebar section.
* 🔄 **Dynamic Subscription Model Sync**: Pulls the models included in your ClinePass plan from `GET /api/v1/users/me/plan`, then cross-checks `GET /api/v1/ai/cline/recommended-models` and `GET /api/v1/ai/cline/models` for the real context window, output limit, vision and reasoning metadata. Only plan models are registered; the built-in catalog remains the fallback when the feed is unavailable, and output reservations are bounded so DSH compaction always fits.
* ⚠️ **Quota Exhaustion Alerts**: Real-time visual warning banners when 5-hour rolling limit reaches 80% (warning) and 95% (exhausted), complete with countdown to reset.
* 📈 **Session Metrics Telemetry**: Live dashboard tracking real in-flight DSH chat requests through the ClineBot provider, prompt and completion tokens, stream latency, and error counts since process startup.
* 📊 **Live Quota Dashboard**: Visual progress bars for 5-hour rolling limits and weekly windows from the official `GET /users/me/plan/usage-limits` API.
* 🔑 **In-UI Key Storage**: Paste your API key directly in the UI; it is saved securely via `ctx.credentials.set()` into `~/.dsh/.credentials.yaml`.
* 🎯 **Model Picker Management**: Granular checkboxes to choose which models appear in the chat picker.
* 💬 **Slash-Command `/cline`**: Check quota, limits, warnings, session metrics, latency, and active model directly from the DSH chat console.

---

## 🏛️ Architecture

```mermaid
graph LR
    subgraph UI [DSH Web Interface]
        Settings["Settings -> ClineBot"]
        Dashboard["Quota / Analytics panel"]
        Composer["Composer cost read-out"]
        Picker["Model picker"]
    end

    subgraph PluginHost [dsh-clinebot Runtime]
        Routes["HTTP: /dsh-clinebot/*"]
        Adapter["lib/adapter.js (ctx.llm LlmAdapter)"]
        Transport["lib/transport/cline-transport.js"]
        Pool["account-pool + session-router"]
        Stats["stats-storage v2 + model-prices"]
        TUI["dsh-TUI settings section"]
    end

    subgraph DSHCore [DeepSeek Harness 0.2.1-rc.2 ... 0.3.0-rc.1]
        Llm["ctx.llm"]
        Credentials["ctx.credentials"]
        Web["ctx.web / settings / commands"]
    end

    subgraph Upstream [ClinePass]
        Chat["api.cline.bot/api/v1/chat/completions"]
        Quota["users/me/plan/usage-limits"]
        Plan["users/me/plan"]
    end

    Settings --> Routes
    Dashboard --> Routes
    Composer --> Routes
    Picker --> Llm
    Llm --> Adapter
    Adapter --> Pool
    Adapter --> Transport
    Transport --> Chat
    Adapter --> Stats
    Routes --> Stats
    Routes --> Credentials
    TUI --> Routes
    Adapter --> Quota
    Adapter --> Plan
```

---

## ✨ Features & Module Breakdown

* **`lib/adapter.js`**:
  Registers the `ClineBotAdapter` directly on `ctx.llm`: streaming, model catalogue, reasoning effort, pre-first-token account failover, retry policy, usage accounting and provider metadata.
* **`lib/transport/cline-transport.js`**:
  OpenAI-compatible SSE transport with connect/idle timeouts, abort handling and upstream error classification.
* **`lib/models.js` / `lib/model-capacity.js` / `lib/model-catalog.js`**:
  Dynamic subscription catalogue, curated fallback properties, reasoning efforts, custom models and plan parsing (`parsePlanIncludedModels`, `getAllModels`, `getDynamicModels`). The capacity module keeps the ClinePass table and bounds the output reservation by the active window; the catalog module joins the `clinePass` feed with `/ai/cline/models` by the last id segment.
* **`lib/adapter-messages.js`**:
  Builds the OpenAI-compatible message list. Tool-result images are replayed in a following user message (OpenAI-compatible gateways do not accept image parts inside a `tool` message); unresolved attachments keep their visible placeholder text.
* **`lib/model-prices.js`**:
  Explicit local cost estimates with per-model overrides. Unknown models stay `unpriced` instead of being reported as $0. When a newly discovered model has no price, the optional `priceAutoSync` setting fetches the public models.dev catalog (at most once per missing set every 6 hours); turn it off in the price card or set `priceAutoSync: false` while keeping the manual Sync button.
* **`lib/multimodal-budget.js`**:
  Offloads images from earlier turns into stable text placeholders and enforces `maxPayloadMb`, reducing prompt-cache churn and oversized ClinePass requests. `offloadedImages` is included in session telemetry.
* **Model tools in Settings → ClineBot → Models**:
  The per-model **Ping** button calls `POST /models/probe` and shows TTFT; **Apply visibility** calls `POST /models/visible` after choosing the visible models and plan-only filter.
* **Per-model advanced settings**:
  The model-row editor also exposes image input, temperature, top_p and stop sequences. Values live in `modelContextOverrides` / `customModels`, survive plan sync, apply only when DSH omits the value, and clear when the field is emptied.
* **`lib/stats-storage.js`**:
  Persistent JSON telemetry v2: cache buckets, estimated cost, TTFT/latency, sessions and day/month/model/account aggregates. v1 files upgrade on read.
* **`lib/account-pool.js` / `lib/session-router.js`**:
  Credential discovery, usage-aware least-used and round-robin rotation, sticky sessions and cooldown recovery.
* **`lib/cline-client.js`**:
  `fetchUsageLimits`, credential save, smoke test and the model catalogue cache.
* **`lib/index.js`**:
  Cordis lifecycle: adapter registration, optional HTTP routes, quota warnings, `/cline` command, one-time cleanup of the old provider entry and TUI section registration.
* **`lib/tui-settings.js`**:
  `dsh-TUI` section for key, base URL, model filters, active account, context window and output cap.
* **`lib/client.js`**:
  Native `settings.section` plus sidebar meter, center-column quota/analytics panel (modal fallback) and composer cost read-out. No emojis, no full-page panel swap.

---

## Requirements

- **DSH** `>=0.2.1-rc.2 <0.2.2-0 || >=0.2.2-rc.0 <0.2.3-0 || >=0.2.3-alpha.0 <0.2.4-0 || >=0.3.0-alpha.1 <0.4.0-0 || >=0.4.0-alpha.0 <0.5.0-0` (the `0.2.1`, `0.2.2`, `0.2.3`, `0.3.0` and `0.4.0-alpha.1` cores).
- **Node.js** 22+ (DSH 0.2.3-alpha.2 itself requires Node 24.22.3+).
- A **ClinePass subscription and API key**. ClineBot registers directly with `ctx.llm`; there is no transport switch or loopback proxy.

## 📦 Installation

```bash
dsh plugin --profile web add @goodandready/dsh-clinebot
```

Restart your DeepSeek Harness instance and refresh the browser.

### Convenience endpoints

| Endpoint | Purpose |
| --- | --- |
| `GET /dsh-clinebot/analytics?groupBy=model\|day\|session&from=&to=` | Aggregated requests, tokens, estimated cost, success rate and TTFT |
| `GET /dsh-clinebot/prices` | Local price table used by the composer read-out |
| `GET /dsh-clinebot/accounts/usage` | Per-account quota snapshot |
| `GET /dsh-clinebot/stats/export?detailed=1` | CSV with cache, cost, TTFT and latency columns |

---

## 💬 Slash-Command `/cline`

From any DSH chat session, type `/cline` to inspect quota, warning alerts, and session telemetry:

```text
### 🤖 ClinePass Status (ClinePass)
* Latency: ✅ 210 ms
* Active Key: CLINEBOT_API_KEY (credentials)
* Default Model: `cline-pass/deepseek-v4.1-flash`

⏱ 5-Hour Window: [████░░░░░░] 42% (resets: 18:00)
📅 Weekly Window: [██████░░░░] 60% (resets: Sep 8)
* Account: `developer@example.com`

📈 Session Metrics:
* Requests: 14 calls
* Tokens: ~8,450 (Prompt: 6,100 | Completion: 2,350)
* Last Latency: 210 ms
```

---

## ⚙️ Configuration Reference (DSH Settings & Web UI)

In DeepSeek Harness 0.2.x, 0.3.x and 0.4.x (this plugin supports `>=0.2.1-rc.2 <0.2.2-0 || >=0.2.2-rc.0 <0.2.3-0 || >=0.2.3-alpha.0 <0.2.4-0 || >=0.3.0-alpha.1 <0.4.0-0 || >=0.4.0-alpha.0 <0.5.0-0`), settings are managed natively via the DSH Web UI Settings card or `PUT /dsh-clinebot/config`, with API keys persisted securely in DSH Credentials storage (`~/.dsh/.credentials.yaml`).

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
  priceCatalogUrl: https://models.dev/api.json
  priceCatalogPath: ~/.dsh/clinebot-prices.json
  priceAutoSync: true
  eventLogPath: ~/.dsh/clinebot-events.json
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

### Configuration Parameters

| Parameter | Type | Default | Description |
|:---|:---|:---|:---|
| `enabled` | `boolean` | `true` | Enable or disable the ClineBot provider bridge in DSH |
| `baseUrl` | `string` | `"https://api.cline.bot/api/v1"` | ClinePass OpenAI-compatible base URL |
| `apiKeyEnv` | `string` | `"CLINEBOT_API_KEY"` | Environment variable / credentials key name |
| `defaultModel` | `string` | `"cline-pass/deepseek-v4.1-flash"` | Default selected model ID for chat and smoke tests |
| `disabledModels` | `array` | `[]` | List of model IDs hidden from the DSH chat picker (new subscription models are auto-enabled) |
| `customModels` | `array` | `[]` | User-defined gateway models (`[{ id, name, contextLength, maxTokens, category, isReasoning, input }]`) |
| `modelReasoningDefaults` | `object` | `{}` | Configured default reasoning effort per model (`low`, `medium`, `high`, `max`) |
| `modelContextOverrides` | `array` | `[]` | Per-model context, modality and sampling overrides (`[{ modelId, contextLength, maxTokens, input, temperature, topP, stop }]`); `topP` is a plugin-level request default because DSH has no `top_p` option |
| `statsPath` | `string` | `"~/.dsh/clinebot-stats.json"` | Persistent on-disk path for token usage analytics |
| `priceCatalogUrl` | `string` | `"https://models.dev/api.json"` | Public price catalog used by the optional sync |
| `priceCatalogPath` | `string` | `"~/.dsh/clinebot-prices.json"` | Local cache for the public price catalog |
| `priceAutoSync` | `boolean` | `true` | Fetch models.dev for newly discovered models without a price; the manual Sync button remains available when off |
| `eventLogPath` | `string` | `"~/.dsh/clinebot-events.json"` | Ring buffer for account cooldown/recovery/routing history |
| `statsRetentionDays` | `number` | `95` | Retention for day/hour/session telemetry; 0 keeps everything |
| `dailyBudgetUsd` | `number` | `0` | Optional estimated daily spend guard; 0 disables it |
| `monthlyBudgetUsd` | `number` | `0` | Optional estimated monthly spend guard; 0 disables it |
| `accounts` | `array` | `[]` | Additional accounts for multi-account failover and quota rotation (`[{ label, apiKeyEnv }]`) |
| `activeAccount` | `string` | `""` | Manually pinned active account env name (empty for least-used auto routing) |
| `timeoutMs` | `number` | `15000` | HTTP probe timeout in milliseconds |
| `retryMaxRetries` | `number` | `3` | Automatic retries after a failed model request (0 disables); applies to rate-limit and transport failures |
| `smokeTimeoutMs` | `number` | `25000` | Timeout for smoke test chat completions in milliseconds |
| `streamIdleTimeoutMs` | `number` | `30000` | Idle timeout between SSE stream chunks in milliseconds |
| `enabledModels` | `array` | *(deprecated)* | Read-only in public config; rejected on `PUT /config` in favor of `disabledModels` |
| `dynamicModels` | `array` | `[]` | Dynamic models automatically synced from the official plan |
| `filterModelsByPlan` | `boolean` | `true` | Hide models outside the active subscription plan |
| `visibleModels` | `array` | `[]` | Exact subset of models exposed in the picker (empty means all) |
| `contextWindow` | `number` | `0` | Global context override in tokens (0 follows the catalog) |
| `maxOutputTokens` | `number` | `-1` | Per-turn output cap (`-1` derives, `0` omits the field) |
| `modelRoutes` | `object` | `{}` | Per-model account routing map |
| `accountMode` | `string` | `"least_used"` | Account selection strategy: `least_used` or `round_robin` |
| `webSearch` | `boolean` | `true` | Register the native DSH web search provider |
| `offloadSeenImages` | `boolean` | `true` | Replace historical images with stable text placeholders |
| `maxPayloadMb` | `number` | `40` | Multimodal request payload budget |
| `priceOverrides` | `object` | `{}` | Per-model USD per 1M token rates |

The full schema (including display toggles and cache paths) is defined in `lib/config.js`.

---

## 🌐 HTTP API Endpoints

All endpoints are registered under `/dsh-clinebot/*` and protected against untrusted cross-site origins (same-origin and loopback allowed). Control endpoints enforce a 256 KiB request payload limit:

### Management & Control Endpoints (Max 256 KiB)
* `GET /dsh-clinebot/status` — Live status report including provider health, active credential, quota, and session metrics.
* `GET /dsh-clinebot/config` — Diagnostic endpoint returning public configuration without secret keys.
* `PUT /dsh-clinebot/config` — Update configuration fields. Accepts only known schema properties (unknown fields or deprecated `enabledModels` return `400 Bad Request`). Custom models are managed here through `customModels`; there is no separate custom-model route.
* `POST /dsh-clinebot/save-key` — Saves a key into DSH credentials service under a valid `CLINEBOT_API_KEY*` name.
* `POST /dsh-clinebot/key/verify` — Validates a candidate API key against `api.cline.bot` and returns account email and plan name.
* `POST /dsh-clinebot/smoke` — Runs a live latency test ping and reports TTFT.
* `GET /dsh-clinebot/usage` — Rolling quota windows of the active account.
* `GET /dsh-clinebot/accounts/usage` — Live quota windows for every account in the pool.
* `GET /dsh-clinebot/accounts/history` — Cooldown, recovery and routing decisions from the event ring buffer.
* `POST /dsh-clinebot/accounts` — Add account to the multi-account pool.
* `POST` / `DELETE /dsh-clinebot/accounts/delete` — Delete account from the pool with atomic credential preservation.
* `POST /dsh-clinebot/accounts/active` — Switch or pin active account (or empty for auto least-used routing).
* `POST /dsh-clinebot/accounts/rename` — Rename an account without touching its key.
* `POST /dsh-clinebot/accounts/key/clear` — Remove an account's key while keeping the pool entry.
* `GET /dsh-clinebot/keys/discovered` — Locally discovered Cline keys, masked and identified by an opaque id.
* `POST /dsh-clinebot/keys/discovered/import` — Import a discovered key server-side by id; the secret never reaches the browser.
* `POST /dsh-clinebot/models/sync` — Synchronizes models with your active subscription plan.
* `POST /dsh-clinebot/models/toggle` — Toggles models via `disabledModels` (atomic Volatile preservation).
* `POST /dsh-clinebot/models/context` — Set context length, max output tokens, input modalities (`input`) and sampling defaults (`temperature`, `topP`, `stop`), restore defaults or vendor limits, or apply in bulk. Reset is this same route with `reset: true`; there is no `DELETE` variant.
* `POST /dsh-clinebot/models/visible` — Set the exact subset of models exposed in the DSH picker (`visibleModels`).
* `POST /dsh-clinebot/models/probe` — Measure TTFT for one model.
* `GET /dsh-clinebot/stats` — Persistent token and request statistics.
* `GET /dsh-clinebot/stats/session?sessionId=...` — ClineBot-only aggregate for one DSH session.
* `POST /dsh-clinebot/stats/reset` — Reset session request and token statistics.
* `GET /dsh-clinebot/stats/export` — Export statistics as CSV, or JSON with `format=json` (`detailed=1` for extra columns).
* `GET /dsh-clinebot/analytics` — Aggregates by day, hour, model, account and session; supports `errorsOnly=1` and a date range.
* `GET /dsh-clinebot/prices` — Price table used by the composer and analytics.
* `POST /dsh-clinebot/prices/sync` — Download the public price catalog (allowlisted https source, manual redirects).
* `GET`, `HEAD` / `POST /dsh-clinebot/update` — `GET`/`HEAD` report update status; `POST` starts a background exact-version install with process-group cleanup and profile locking.

Consumer endpoints such as `/dsh-clinebot/register`, `/dsh-clinebot/unregister`, `/dsh-clinebot/v1/chat/completions` and `/dsh-clinebot/v1/models` do not exist. Chat goes through the native `ctx.llm` adapter, not an HTTP proxy.

---

## Visual verification

ClineBot settings in DeepSeek Harness, dark theme, v0.6.58:

![dsh-clinebot visual verification](media/visual-verification.png)

---

## 🧪 Testing

Run the automated test suite:

```bash
npm test
```

---

## 📄 License

MIT © [GooDAnDReaDY](https://github.com/GooDAnDReaDY)
