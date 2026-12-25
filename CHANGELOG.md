# Changelog

## [0.6.60] - 2026-12-25

### Fixed
- DSH 0.4.0-alpha.1 compatibility: `engines.dsh`, `dsh.compatibility.dsh` and all DSH peer ranges now accept the 0.4 alpha/beta/RC/stable line (`>=0.4.0-alpha.0 <0.5.0-0`); cordis and schemastery peer ranges accept DSH 0.4 peer versions. Verified against DSH 0.4.0-alpha.1 packages (GitHub #31).

### Added
- `scripts/check-compat.mjs`: semver matrix covers alpha/beta/RC/stable cores across 0.2.1–0.4.0 and checks cordis/schemastery peer versions per tested DSH environment.
- `scripts/check-core-api.mjs`: verifies the runtime DSH exports (`LlmAdapter`, `LlmError`, `ReasoningEffortId`, `ToolCallId`, `credentialRef`, schemastery methods) and plugin core modules load against installed peer packages; wired into `npm test`.
- CI compatibility matrix: installs actual DSH 0.2.1-rc.2, 0.2.2-rc.1, 0.2.3-alpha.2, 0.3.0-rc.1, 0.3.0-rc.4 and 0.4.0-alpha.1 core packages and runs the compat/API gates.

## [0.6.59] - 2026-12-24

### Added
- Vendored internal dsh-plugin-kit 0.2.0 into lib/kit/ (no runtime package dependency).
- Standard files and scripts/dsh-plugin-check.mjs; npm run check:self.

All notable changes to `@goodandready/dsh-clinebot` will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.6.58] - 2026-12-17

### Fixed
- **Settings integrity**: `settingsApi.update()` now merges the stored `plainConfig` instead of the derived public view, so adding an account no longer persists the synthetic `*` context override or a fallback `defaultModel`; all settings writers use a serialized `mutate()` read-modify-write inside the write lock, eliminating lost updates between config, model and account routes.
- **Provider sync and models**: an empty upstream model list no longer wipes the verified catalog or its disk cache; the subscription catalog cache is scoped to the account; `resolveActiveAccountKey` matches labels; `listModels` and `publicConfig` share one visibility rule; `all-original` and per-model limits pass through `boundedOutputLimit`.
- **Adapter/streaming**: the non-stream JSON fallback buffers until content commits (so failover is not blocked by an empty completion); in-band stream errors are normalized via `classifyUpstreamError`, including `RATE_LIMIT`, `INSUFFICIENT_CREDITS` and `AUTH` rotation; consecutive tool-result images are emitted after the whole tool run; `maxPayloadBytes: 0` evicts every image including unknown-size attachments; error-body reads honor abort signals; `resolveAttachments` uses the strict-proxy-safe `attachmentStore`.
- **Stats, prices and probes**: `errorsOnly` reaches `getAnalytics`; the stats logger is wired; valid JSON without `totals` gets a corrupt backup; price sync retries after transient failures; price catalog responses are size-bounded and price maps are prototype-safe; `probeHealth` rejects insecure remote URLs; cooldown and config collection sizes are bounded.
- **Client UI**: account actions no longer trigger duplicate `/accounts/usage` 429s; sidebar polling stops on unmount; composer cost no longer refetches on every usage token; staged settings, model toggles and key verification are race-safe; update actions require a real install result and respect `canAutoUpdate`; failed actions keep forms open; dashboard sub-requests fail independently; zero remaining quota renders as exhausted; numeric inputs validate visibly; price/reasoning maps are `__proto__`-safe; locale interpolation is literal and dead locale keys were removed.
- **Release tooling**: `npm test` checks bundle drift before rebuilding; build and test share the 228 KiB budget; `publish-github.sh` rejects forbidden paths and mirrors `package-lock.json`; `deploy.sh` validates the bundle URL/marker and keeps the web token out of argv; CI keeps a strict shipped-runtime audit and a non-blocking dev-toolchain advisory (the package ships no runtime dependencies; ESLint's `cross-spawn` has no compatible 7.x fix); `zod` is pinned to a fixed version, `lefthook` is a real devDependency, and lockfile metadata is regenerated.

### Changed
- `X-Forwarded-Host` is never used as the origin authority; a reverse proxy must preserve `Host` like DSH's own host fence requires.
- Removed unused locale keys and scoped the dead-key audit so it no longer scans the generated bundle.

## [0.6.57] - 2026-12-16

### Fixed
- **Session-cost pill on clinepass (#30)**: the composer cost pill gate now accepts any `cline*` provider spelling (`clinepass`, `clinebot`, `llm-clinebot`) and empty provider with `cline-pass/` models instead of only two fixed names.
- **Missing composer dock wrapper**: the injection scope falls back to ancestor/global `[data-composer-stat]` / `[data-composer-stats]` containers when `[data-slot="conversation.composer.dock"]` is absent, and retries until the stats pill appears.
- **Local-day analytics**: day buckets are parsed as local midnight, so today's bucket is not dropped in positive UTC offsets.

## [0.6.56] - 2026-12-14

### Fixed
- **DSH Desktop 0.3 settings and quota routes (#29)**: the WebServer already admits a route before dispatch and passes the authenticated `PeerScope` to the handler. `assertTrustedSettingsRequest(req, res, ctx, peer)` now trusts an `owner` peer and no longer calls `connection.admit()` a second time, which failed the Desktop Host/Origin/source fence and produced `Unable to load settings: Forbidden`. Every route declares `auth: 'required'` and forwards the peer; non-owner peers are rejected, and the 0.2.x `requestRejection`/`admit` fallback is unchanged. The updater routes use the same peer contract.
- **Compatibility metadata (#28)**: the previous range `>=0.2.1-rc.2 <0.4.0-0 || >=0.3.0-alpha.1 <0.4.0-0` silently excluded the `0.2.2` and `0.2.3` prerelease tuples under default semver. `engines.dsh`, `dsh.compatibility.dsh` and every `@deepseek-ai/dsh-*` peer now anchor each 0.2 line. `scripts/check-compat.mjs` and the compatibility test verify 0.2.1/0.2.2/0.2.3/0.3.0 in both prerelease modes.
- **DNS-rebinding fence**: without a host admission service, the settings gate now requires the effective `Host`/`X-Forwarded-Host` authority to be a loopback name, so a rebound domain can no longer satisfy the same-authority origin check. The update-status route applies the same rule.
- **Account settings serialization**: add, delete, rename and active-account writes share one queue and re-read `live()` inside the queued task; the pool is capped at 50 entries and quota fan-out uses four in-flight requests.
- **Stale quota routing**: cached usage older than its TTL is ignored by least-used routing and `/cline accounts`.
- **Synthetic context override**: `POST /models/context` mutates persisted `modelContextOverrides` instead of the public view, so the injected `*` row no longer freezes `contextWindow`; bulk overrides are bounded and reject non-finite limits.
- **Smaller correctness fixes**: stream errors cool down the account on the final attempt, the `/models/visible` write goes through schema validation, `planSyncedAt` no longer reads a property off an array, the stats debounce timer is `unref()`-ed, failure-path usage caching is bounded, upstream error text is sanitized, and UTC/local day keys are unified for budgets and analytics.

### Changed
- `/keys/discovered` no longer returns local filesystem paths, and expensive routes (`key/verify`, `models/sync`, `keys/discovered`) are throttled per client.
- `npm test` runs the whole `test/` directory, including the `.mjs` regression test.
- Client requests combine a caller `AbortSignal` with the timeout signal when the platform supports `AbortSignal.any`.

## [0.6.55] - 2026-12-13

### Fixed
- Installation on DSH 0.3.0-rc.1 is no longer rejected: `engines.dsh` and every `@deepseek-ai/dsh-*` peer now accept the 0.3 line (`>=0.2.1-rc.2 <0.4.0-0 || >=0.3.0-alpha.1 <0.4.0-0`), cordis accepts 4.2, and the manifest records `0.3.0-rc.1` as compatible (#400).
- Settings trust checks now use the admission API each core actually exposes: `connection.requestRejection` on 0.2.x and the public `connection.admit` fence on 0.3.0-rc.1, selected by presence at runtime. Missing both warns once and keeps non-loopback requests fail-closed instead of silently skipping the check (#401).
- `GET /dsh-clinebot/status` reports the active admission mechanism as `connectionAuth`, so a degraded host is visible instead of implicit.

### Added
- CI workflow (install, `npm audit --omit=dev --audit-level=high`, build and tests) and `scripts/check-compat.mjs`, which fails when `engines.dsh` or a DSH peer rejects the 0.2 or 0.3 core.
- Tests for both admission APIs, the missing-API fallback and the same-origin allow path.

## [0.6.54] - 2026-12-10

### Added
- **Real ClinePass model capacity (#396, GitHub #26, thanks @Alphafluffykitten)**: dynamic plan entries now join `GET /ai/cline/recommended-models` (`clinePass`) with `GET /ai/cline/models` and the curated capacity table, so models no longer inherit the hardcoded 200K context / 8192 output fallback. Catalog metadata supplies context, completion limit, input modalities and supported parameters; dated aliases keep their wire id and inherit curated vision/reasoning capabilities. Output reservations are bounded by the active window so DSH compaction always has its message budget (`MODEL_SWITCH_COMPACTION_FAILED`). The feed/catalog are cached briefly and degrade to the plan sentence plus static table. Vendor `original*` limits remain separate from the effective ClinePass values.

### Fixed
- **Tool-result images are forwarded (#397, GitHub #27, thanks @Alphafluffykitten)**: `buildOpenAiPayload()` keeps the `tool` message text-only and replays tool-result images in a following `user` message. Unresolved or offloaded images keep their visible placeholder text instead of disappearing.

## [0.6.53] - 2026-12-04

### Added
- UI: native `⭐ Star on GitHub` link in the settings footer (`settings.star_cta`, `en`/`zh`) (#394).

## [0.6.52] - 2026-12-02

### Fixed
- `saveStatsSync` no longer drops statistics silently: write failures are logged through the injected logger, `false` is returned, the error is available via `getLastStatsSaveError()`, and the temporary `.tmp` file is removed on failure (#390).

## [0.6.51] - 2026-11-26

### Added
- **Configurable provider retries (`retryMaxRetries`) (#25, thanks @Sunev)**: `providerRetryPolicy()` no longer hardcodes `maxRetries: 1`; the value now comes from the `retryMaxRetries` setting (default 3, integer 0–10, `0` disables retries entirely and `1` reproduces the previous single-retry behavior). It applies to the retryable `RATE_LIMIT`, `TRANSPORT_ERROR`, `PROVIDER_ERROR` and `STREAM_IDLE_TIMEOUT` failures with a 500ms→5000ms exponential backoff plus 10% jitter, is editable in Settings → ClineBot → Advanced and the TUI, and takes effect immediately without restarting DSH through an atomic provider-route replace.

### Fixed
- **Transient transport failures no longer abort the turn**: an occasional upstream transport hiccup failed the whole agent turn ("fetch failed") because the retry policy allowed only one attempt.

## [0.6.50] - 2026-11-25

### Changed
- **Repository and verification hygiene (#381, #382, #383, #385)**: removed the test-only `resetRateLimits` export and isolated the rate-limit test with unique keys; refreshed `media/visual-verification.png` with the current dark-theme settings UI; clarified in `DESIGN.md`/`TZ.md` that TZ is a historical migration plan and the current contract is DESIGN/README/package; removed stale `0.6.40`/`0.6.41` `.tgz` archives from the repository root. No runtime behavior, API, model catalog, or DSH compatibility changes.

## [0.6.49] - 2026-11-24

### Added
- **DSH 0.2.3-alpha.2 support (#379, GitHub #24)**: `engines.dsh` and all DSH peer ranges are widened to `>=0.2.1-rc.2 <0.2.4-0`; `0.2.3-alpha.2` is listed in `dshReleases`. Verified on an isolated DSH 0.2.3-alpha.2 / Node 24.22.3 profile on MiniPC: the plugin activated, `/dsh-clinebot/status` returned `isRegistered: true` and 11 models, and the client bundle was served; no `incompatible-version` or activation errors. DSH 0.2.1/0.2.2 support and the updater fixes from 0.6.47/0.6.48 are retained.

## [0.6.48] - 2026-11-23

### Fixed
- **Web update detection (#377)**: `findDshCliEntry()` now resolves the `dsh` bin with `realpathSync` before walking to `package.json`. In an nvm install `bin/dsh` is a symlink to `.../@deepseek-ai/dsh/lib/bin.js`; the old walk stayed in `bin/`, returned no CLI, and left `canAutoUpdate: false` on the web profile. The resolved path is used for the `manifest.bin` comparison; a POSIX symlink regression test covers it.

## [0.6.47] - 2026-11-23

### Fixed
- **Desktop update button (#374, GitHub #23)**: `isTrustedUpdateRequest` now accepts a request admitted by the host connection gate even when DSH Desktop strips `Origin` and `Sec-Fetch-Site`, while still requiring a loopback peer and Host. `detectRuntime` resolves the bundled `app.asar/dsh/node_modules/@deepseek-ai/dsh-desktop-host/lib/cli.js`, so `canAutoUpdate` is true on Desktop. Installs run Electron in Node mode (`ELECTRON_RUN_AS_NODE=1`, `--expose-internals`) with the profile directory name (`desktop`) instead of `argv[2]` (`web`); `--registry` is preserved. `checkUpdateStatus` reports the effective profile name.

## [0.6.46] - 2026-11-22

### Fixed
- **Retry policy shape (#371, GitHub #21)**: `providerRetryPolicy()` now returns a flat `ResolvedRetryPolicy` with finite `initialDelayMs`/`maxDelayMs`/`jitterRatio`. The nested `backoff` object is gone, so a recoverable upstream failure no longer produces a NaN delay and a non-JSON `llm/retry` event that aborts the turn.

### Added
- **Per-model advanced settings (#372, GitHub #22)**: model rows in Settings → ClineBot now expose image input, temperature, top_p and stop sequences; custom models can declare image support. The values live in `modelContextOverrides`/`customModels`, survive plan sync, apply as request defaults only when DSH omits the value, and clear when the field is emptied.

## [0.6.45] - 2026-11-19

Single release for the correctness batch: eight issues, one merge, one deployment.
The intermediate `0.6.44` artifact was published briefly while the batch was still
open and is superseded by this release, which contains all of its commits.

### Adapter and server
- **HTTP-date Retry-After (#357)**: both the delta-seconds and the date form are parsed, and the immediate-retry hint 0 is no longer discarded.
- **Filtered answers are errors (#354)**: `content_filter` and every other non-stop reason finish with `kind: error` instead of looking complete.
- **No empty user turn (#356)**: a turn built from empty blocks is skipped instead of being sent as `content: ""`.
- **TTFT on the JSON fallback (#360)**: `onFirstToken` fires before the first delta, so non-streaming responses report a real first-token time.
- **Serialized settings writes (#339)**: `replace` and `update` share one promise chain, so two mutations cannot race on the same revision.

### Client
- **Field-level validation error (#359)**: a numeric row reports its own out-of-range value and marks the input `aria-invalid`.
- **Expander is a button (#348)**: the custom-model header is keyboard reachable, exposes `aria-expanded` and keeps its previous look.
- **Structural footer rule (#358)**: the column layout no longer depends on a hashed host class name.

## [0.6.43] - 2026-11-19

### Security
- **Update status is loopback-only (#336)**: the read branch answered before the trust gate, exposing the installed version and profile layout to any network peer.
- **Registry version is validated before install (#338)**: a value that is not a real semver is treated as "no update", so a poisoned registry response cannot become an npm specification.
- **Expensive routes are throttled (#337)**: smoke, model probe, price sync and per-account usage answer 429 inside their minimum interval instead of burning quota.
- **Discovered keys expose no path (#353)**: the response now carries only an opaque id, the source and a four-character mask.

### Fixed
- **Collision-free cache temp files (#352)**: price and account-event caches use a random suffix, so two same-millisecond writes no longer race on rename.
- **CSV formula neutralization (#355)**: leading whitespace and control characters no longer bypass the `=`, `+`, `-`, `@` guard.

## [0.6.42] - 2026-11-19

### Fixed
- **Cooldown on the last attempt (#341)**: both failure branches now mark the account cooldown before deciding whether another attempt remains, so a single-account install no longer retries a throttled key on the very next turn.
- **Stalled streams rotate the pool (#340)**: `STREAM_IDLE_TIMEOUT` is retryable in the adapter policy and in the stream failure set, so an upstream that accepts the connection and then goes silent fails over instead of aborting the turn.
- **Released sockets (#346)**: `readSseEvents` cancels the reader in `finally` when a consumer stops at `[DONE]` or detaches without an error, so the response body is drained instead of waiting for garbage collection.
- **Usage of failed attempts (#347)**: stream-failure telemetry is recorded before the retry decision, so tokens the upstream already billed reach statistics, cost estimation and the budget guard.

## [0.6.41] - 2026-11-17

### Added
- **Per-surface display toggles (#344)**: Settings → ClineBot → Integrations now carries a switch for the quota panel, the update banner, the account history button, the model latency probe, the price section, the usage statistics section and the diagnostics section. All seven default to visible, and hiding a surface leaves the adapter, the HTTP routes and the stored data untouched. The settings section itself and the collapsed Advanced group are documented as intentionally toggle-free.

## [0.6.40] - 2026-11-17

### Fixed
- **Localization completeness (#350)**: session telemetry summaries and the compact stats lines, the model-limit tooltip, the "original" provider fallback, key-validation statuses and quota countdown units now come from the `en`/`zh` dictionaries instead of hardcoded English. The stray Chinese literals in the fallback paths are gone, so an English session can no longer receive a Chinese "resetting" label.

### Changed
- **Stylesheet lifecycle (#351)**: the injected style tag is created inside `ctx.effect` and removed when the plugin unloads, so a reload no longer reuses a leftover node. Injection still runs synchronously, keeping the sidebar and composer seats styled at boot.

## [0.6.39] - 2026-11-17

### Changed
- **Repository git hooks**: `lefthook` is now a dev dependency with a `lefthook.yml` that runs the client bundle drift check on commit and the full test suite before a push. The machine-level hook shims previously could not resolve the binary, so every check was performed by hand. No runtime code, bundle bytes or package contents change beyond `devDependencies` in the manifest.

## [0.6.38] - 2026-11-16

### Changed
- **Client bundle diet (#349)**: removed the dead `settings.models.provider-card` seat and its module, 14 unreachable locale keys in both dictionaries, unused CSS families (`.cb-provider-*`, `.cb-composer-cost*`, the legacy `.cb-bar-*` aliases, `.cb-btn-disabled`, `.cb-state-ok`) and seven redundant locals in the model table. The seat is now listed as retired by the client slot test. `lib/client.js` dropped from 221 334 to 218 140 bytes across this release.

### Fixed
- **Failed reads no longer look like empty data (#345)**: the sidebar quota meter, the quota panel, the account quota column and the settings page now distinguish loading, empty and error. A failing `usage`, `status` or `accounts/usage` call shows the server message instead of silently rendering "no data", `ok: false` replies are treated as failures, and the settings page reports a real load error instead of reusing the loading string.

## [0.6.37] - 2026-11-16

### Security
- **Cross-port loopback CSRF (#335)**: `isTrustedSettingsRequest` now compares the full origin authority (hostname and port, with protocol-default fallback) against the request `Host`, so a page served from another loopback port can no longer reach the write routes. Body-bearing non-GET requests must send `Content-Type: application/json` or receive `415`, which removes the browser "simple request" delivery path.

### Fixed
- **Account-scoped authentication failures (#343)**: HTTP 401 is treated as an account problem instead of a request problem. The failing account receives a five-minute `upstream_auth` cooldown and the request rotates to the next key in the pool; `AUTH` is raised only after every configured account has been tried.
- **Large payload verification (#342)**: measured on Node 22 / undici that the Fetch 64 KiB keepalive body limit is not enforced, and added a regression test proving that a 96 KiB body reaches the upstream, so a future runtime change cannot break long-context requests silently.

### Documentation
- Design contract, TZ, `index.md`, `AGENTS.md` and the three READMEs now match the actual `0.6.36` state: the 28 registered routes, the real module list, test and bundle counts, and no references to the removed `/register`, `/unregister`, `/v1/*` or `/models/custom` endpoints.

## [0.6.36] - 2026-11-12

### Fixed
- **Upstream error classification & model failover**: Accurately distinguish upstream HTTP 403 `ENTITLEMENT_ERROR` and model plan subscription messages from invalid credentials, mapping them to `MODEL_UNSUPPORTED` and allowing failover across accounts in the pool instead of misleading the user with "API key is invalid" (#332).
- **Diagnostic credential redaction**: Automatically sanitize API keys and Bearer tokens in error diagnostics and telemetry to prevent sensitive credential leakage.
- **Client & bundle optimization**: Replaced empty catch blocks across client components and server code, keeping the client bundle strictly within size limits (221 KiB).

## [0.6.35] - 2026-11-11

### Fixed
- **Repository & deployment documentation**: Added `AGENTS.md`, `index.md`, and `deploy.sh` to git tracking, removed them from `.gitignore`, and marked them `export-ignore` in `.gitattributes` (#327).
- **Clean GitHub mirror tree**: Excluded internal `scripts/` and `test/` directories from `scripts/publish-github.sh` allowlist and added them to `FORBIDDEN` so only product files reach the public GitHub repository (#328).
- **Error observability**: Replaced silent `.catch(() => {})` handlers across `lib/models-cache.js`, `lib/routes/accounts.js`, `lib/provider-sync.js`, `lib/index.js`, and `lib/transport/cline-transport.js` with structured logger warnings and explicit intent annotations (#329).

## [0.6.34] - 2026-11-09

### Fixed
- **Cordis 4.1.0 activation compatibility**: Resolved plugin activation failure on DSH 0.2.2-rc.1 with bundled cordis 4.1.0 (`cannot get property "webServer" without inject`), preventing in-app market installation rollbacks (#317, GitHub #20).
- **Safe service proxy**: Wrapped `webCtx` with a safe proxy intercepting `webServer` property reads on strict cordis fibers and ensured idempotent route registration.
- **Defensive updater & account-pool service reads**: Used `service(ctx, webServer)` in updater registration and `service(ctx, settings)` during account pool rotation to eliminate uncaught strict-proxy getter exceptions.
- **Widened peer dependencies**: Updated peer dependency on `@deepseek-ai/cordis` to `~4.0.5 || ~4.1.0`.
- **Truncated model response handling**: Checked `length` and `max_tokens` before tool-call checks in `finishChunk` to ensure `max-tokens` is reported even with partial tool calls; yield `STREAM_TRUNCATED` on premature stream disconnects without `finish_reason` or `[DONE]` (#318).
- **HTTP error & cancellation telemetry**: Captured provider HTTP errors (429, 500, 401) and connection errors in attempt statistics; marked user cancellations after first token with `aborted: true` instead of successful completion (#319).
- **Per-model routing priority**: Prioritized model-specific account routes over general pinned accounts (`model_route` > `pinned_active`) (#320).
- **Client icon primitives**: Wired `IconChevronDownOutline14` in `src/client/primitives.js` and `icons.js` matching `DESIGN.md` design contract (#321).
- **Export cleanup & router diagnostics**: Connected `getSessionRouterStatus` to `GET /dsh-clinebot/status` for cooldown visibility and included `retentionDays` in stats summary (#322).
- **Repository hygiene**: Verified merge status and removed 7 fully-merged legacy branches and obsolete audit worktrees (#323).

## [0.6.33] - 2026-11-09

### Security & Hardening
- **Unified Base URL Verification**: Aligned `baseUrl` checks in `lib/routes/auth.js` (`key/verify`) and `lib/cline-client.js` (`smokeChat`) with canonical `isSecureRemoteBaseUrl`, allowing IPv6 loopback (`http://[::1]`) while strictly rejecting remote non-HTTPS endpoints (#307).
- **Updater Profile Isolation (`DSH_HOME`)**: Updated `detectRuntime()` in `lib/updater.js` to resolve `profileDir` relative to `dshHome()`, preserving complete directory and lock isolation across DSH profiles (#308).

### Architecture & Decomposition
- **Adapter Decomposition**: Extracted streaming and catalog helper functions into `lib/adapter-helpers.js`, reducing `lib/adapter.js` to 522 lines and securing comfortable headroom below the 600-line architecture limit (#309).
- **Client Components Decomposition**: Extracted `ModelRow` and `AnalyticsPanelView` into dedicated subcomponents, reducing `models-section.js` (264 lines) and `dashboard-dialog.js` (376 lines) well under the 500-line client limit (#310).
- **Session Router Lifecycle Cleanup**: Added `resetSessionRouter()` call to the plugin unload effect in `lib/index.js`, preventing stale session bindings across plugin re-applies (#311).
- **Default Models Cache Fallback**: Connected `defaultModelsCachePath()` as the standard fallback when `modelsCachePath` is empty or invalid, ensuring models snapshot persistence inside `$DSH_HOME` (#312).

### UI & Accessibility
- **Reduced Motion Support**: Added `@media (prefers-reduced-motion: reduce)` to disable progress bar and chevron transitions for users with motion sensitivity (#313).
- **Design Contract Refresh**: Updated `docs/design/DESIGN.md` to reflect native `ClineBotAdapter extends LlmAdapter` on `ctx.llm` and remove obsolete legacy notes (#314).

## [0.6.32] - 2026-11-07

### Security & Architecture
- **Unified Base URL Validation**: Replaced ad-hoc `baseUrl` checks in settings and accounts routes with canonical `isSecureRemoteBaseUrl`, properly supporting IPv6 loopback (`[::1]`) and validating remote endpoints uniformly across smoke testing and config updates (#302).
- **Symlink Traversal Prevention in Key Discovery**: Switched to `fs.lstatSync` and explicit `!isSymbolicLink()` checks when scanning `~/.cline` for API keys, blocking symlink traversal attacks from untrusted directories (#303).
- **Models Catalog Decomposition**: Extracted disk cache management to `lib/models-cache.js`, reducing `lib/models.js` complexity and enforcing the strict file size limit under 600 lines (#304).

## [0.6.31] - 2026-11-07

### Security & Bug Fixes
- **Profile Data Isolation (`DSH_HOME`)**: Stats, event logs, price cache, and models cache resolve strictly within the active `DSH_HOME` directory, preventing data leakage into `$HOME/.dsh` when isolated profiles are configured (#299).
- **Updater Hostname Hardening**: Origin hostname verification in `isTrustedUpdateRequest` now strictly uses `isLoopbackHostname`, rejecting non-loopback domains starting with `127.` such as `127.attacker.example` (#294).

## [0.6.30] - 2026-11-06

### Fixed
- **Stream transport idle timer (#296)**: removed premature `timer.unref()` in `readChunkWithIdle()` that caused Node 22 event loops to exit early with pending promises during stream idle waits. Timer cleanup is reliably handled in `finally` via `clearTimeout`.

### Changed
- **Default on-screen indicators disabled (#297)**: `showSidebarQuota` and `showComposerCost` are now disabled (`false`) by default upon clean installs, ensuring an uncluttered UI out-of-the-box. Users can enable either indicator explicitly in Settings -> ClineBot -> Integrations.

## [0.6.29] - 2026-11-06

### Fixed
- **DSH Desktop key verification (#295, GitHub #19)**: `assertTrustedSettingsRequest()` now accepts a write after `connection.requestRejection()` has admitted it, even when Desktop strips `Origin`/`Referer`. Host auth is called once, and unauthenticated loopback writes still require Origin/Referer.

## [0.6.28] - 2026-11-05

### Security
- **Loopback hostname bypass (#294)**: URL hostnames are now matched exactly as `localhost`, `::1` or a valid `127.0.0.0/8` address; names such as `127.0.0.1.evil.example` no longer pass the HTTPS gate.

## [0.6.27] - 2026-11-05

### Security
- **Updater Windows environment (#289)**: the environment allowlist is case-insensitive, so Windows `Path` and `ProgramFiles(x86)` survive into the child installer.
- **Updater registry credentials (#290)**: npm registry/proxy URL userinfo is stripped before the child installer starts.
- **Complete write-path guard (#288)**: adapter telemetry and the models sync route no longer write stats or price caches outside `$DSH_HOME`; invalid paths fall back instead of being used.
- **Dangling symlink guard (#291)**: `isSafeDataPath()` rejects symlinks whose target does not exist, closing the remaining symlink escape from #269.
- **Native settings HTTPS gate (#292)**: remote chat and usage requests reject plain HTTP `baseUrl` even when the value came from native settings.
- **Credential name allowlist (#293)**: `apiKeyEnv`, account env names and credential resolution accept only `CLINEBOT_API_KEY` names; invalid names cannot read arbitrary environment credentials.

## [0.6.26] - 2026-11-05

### Security
- **Updater proxy credentials (#285)**: proxy env values are stripped of URL userinfo before being passed to install scripts.
- **Native settings path guard (#286)**: unsafe `statsPath`, `eventLogPath`, `modelsCachePath` and `priceCatalogPath` values are ignored by startup/sync and rejected by write routes, not only by the HTTP config handler.
- **Prototype-safe price/config dictionaries (#287)**: price catalogs, config snapshots and account snapshots keep `__proto__` as own data instead of changing object prototypes.

## [0.6.25] - 2026-11-04

### Added
- **DSH 0.2.2 support** (#284): engine and peer ranges now cover `>=0.2.1-rc.2 <0.2.3-0`; `0.2.2-rc.1` is verified and recorded in `dshReleases`.

## [0.6.24] - 2026-10-28

### Security
- **Fail-closed source gate** (#250): without `connection.requestRejection`, remote requests are rejected regardless of spoofable `Origin`/`Referer`/`Sec-Fetch-Site`/`X-Forwarded-Host`; loopback remains allowed.
- **Allowlisted updater env** (#267): the child install process receives only safe OS/npm/DSH variables, not API keys, auth tokens, proxy credentials or other secrets.
- **Symlink-safe data paths** (#269): realpath/ancestor resolution rejects symlink escapes and profile/config targets.
- **Prototype-safe telemetry** (#281): stats and session dictionaries use null-prototype maps; `__proto__` session/model keys no longer mutate `Object.prototype`.

## [0.6.23] - 2026-10-28

### Fixed
- **Profile-file path guard** (#269): data paths must be `.json`, must stay inside `$DSH_HOME`, and cannot point at `profiles/**/package.json`, settings, credentials or TypeScript configs.
- **Explicit credential rollback failure** (#272): if settings persistence and credential rollback both fail, the API now reports `partial`/`credentialOrphan` with the env name and keeps the key available for cleanup/retry instead of hiding it.
- **Settings merge on account add** (#280): account additions use `settingsApi.update({ accounts })` and a fresh config read, preserving concurrent `timeoutMs` and other setting changes.

## [0.6.22] - 2026-10-28

### Fixed
- **Updater env scrub** (#267): child install processes no longer inherit API keys, tokens, secrets, passwords, DSH/CommandCode credentials or npm auth tokens.
- **Committed-stream failover** (#273): the native adapter no longer retries on another account after a client-visible chunk, so two responses cannot be mixed.
- **Atomic account mutations** (#274, #272): additions are serialized, credentials are rolled back when settings persistence fails, and discovered-key imports keep the opaque id until success for retry.
- **SSRF and path hardening** (#268, #269): `priceCatalogUrl` is https models.dev-only with manual redirects; data paths must stay inside `$DSH_HOME`.
- **CSV export** (#270): RFC 4180 escaping and formula neutralization for model/session keys.
- **Multimodal payload** (#275, #276): the serialized request (images, text and tools) is measured against `maxPayloadMb`; failed image reads become text blocks instead of fake `image_url` values.
- **Transport timeouts and limits** (#277, #278): non-SSE bodies have an idle timeout and cancellation; oversized SSE events and response bodies cancel the reader.
- **FREE catalog diff** (#271): `isCatalogDifferent()` now detects free-status changes.

## [0.6.21] - 2026-10-28

### Fixed
- **Startup catalog backfill** now also refreshes an existing but stale catalog (older than 5 minutes), not only a completely unsynced profile. This makes the 15-second retry work on WEB profiles that already had a `planSyncedAt` value.

## [0.6.20] - 2026-10-28

### Fixed
- **Catalog backfill without manual Sync**: auto-discovery retries after 15 seconds when the plan has not been synced yet, and refreshes the model/free/dated catalog every 6 hours. An in-flight guard prevents overlapping discovery runs.

## [0.6.19] - 2026-10-28

### Added
- **FREE catalog annotations**: models whose ID/name is free are marked `FREE`, sorted first inside their group, shown with a badge in Settings, and tagged `[FREE …]` in the DSH model picker.
- **Free filter** in Settings → ClineBot → Models.

## [0.6.18] - 2026-10-28

### Added
- **DSH 0.2.1-rc.4** is admitted and recorded in `dsh.compatibility.dshReleases`; the health matrix now covers rc.2, rc.3 and rc.4.

### Fixed
- **Insufficient credits** (HTTP 402): classified separately as `INSUFFICIENT_CREDITS`; the account is cooled down for 5 minutes only for the affected model, so other models keep working.
- **Oversized requests** (HTTP 413 / JSON node limit): classified as non-retryable `REQUEST_TOO_LARGE` with an actionable message instead of a generic upstream error.

## [0.6.17] - 2026-10-28

### Fixed
- **Dated ClinePass models** (GitHub #18): model sync and auto-discovery now consult `GET /models` and add dated variants such as `cline-pass/deepseek-v4.1-flash-1017` when their stable plan alias is included. Regular usage refreshes do not make the extra catalog request.

## [0.6.16] - 2026-10-21

### Fixed
- **DSH 0.2.1-rc.3 compatibility** (GitHub #17): `engines.dsh` now accepts the whole 0.2.1 prerelease line (`>=0.2.1-rc.2 <0.2.2-0`) instead of pinning rc.2. The compatibility metadata, DSH peer ranges and `dshReleases` map include rc.3.

## [0.6.15] - 2026-10-21

### Added
- **Multimodal budgeting** (#257): the adapter now runs `optimizePromptCacheAndBudget`, honors `offloadSeenImages` and `maxPayloadMb`, and records `offloadedImages` in session telemetry.
- **Model controls** (#258): per-model **Ping** calls `POST /models/probe` and shows TTFT; **Apply visibility** calls `POST /models/visible`.
- **Price auto-sync switch** (#259): `priceAutoSync` is available in settings and the price card, and is documented in all three READMEs.

### Fixed
- **Write-route source gate** (#261): POST/PUT without `Origin`/`Referer` are rejected fail-closed, closing the dsh-lanmode loopback-bridge write bypass.
- Removed test-only exports (`getDefaultModelIds`, `resetPriceSyncState`, `clearAccountCooldown`, `releaseSession`) and wired `configReader` into the host path.
- Added `.gitattributes` (`* text=auto eol=lf`) and normalized tracked files.

## [0.6.14] - 2026-10-21

### Fixed
- **Settings source gate**: remote clients can no longer pass by spoofing `Sec-Fetch-Site`; `X-Forwarded-Host` is trusted only from a loopback reverse proxy. Added regression cases for both bypasses.
- **Theme regression**: replaced 58 hardcoded colors in the client stylesheet with DSH theme tokens and `color-mix`, restoring light/dark compatibility and matching `DESIGN.md`.

### Changed
- Extracted attempt telemetry into `lib/adapter-telemetry.js`; `lib/adapter.js` is back under the 600-line budget.
- The decomposition test now scans every server module instead of a hand-maintained allowlist.

### Removed
- Dead/test-only exports `clearAccountEvents`, `getDiscoveredKey` and `clearDiscoveredKeysCache` (with tests adjusted to the production API).
- Annotated intentional best-effort catches and removed stale `.tgz` artifacts from the workspace.

## [0.6.13] - 2026-10-21

### Added
- **Automatic price refresh for new models**: model sync and auto-discovery compare the newly added IDs with the public catalog and fetch models.dev only when coverage is missing. Repeated misses are throttled, and the model-sync response includes a `priceSync` summary.

## [0.6.12] - 2026-10-21

### Added
- **Analytics filters**: filter by model, account and errors directly in the analytics panel; `GET /analytics` now accepts `errorsOnly=1`.
- **Custom range**: 24-hour preset plus `datetime-local` from/to inputs, evaluated in the browser's local timezone.

## [0.6.11] - 2026-10-21

### Added
- **Account event history**: cooldowns, automatic/manual recoveries and routing decisions are kept in a 200-entry ring buffer at `eventLogPath`, exposed through `GET /dsh-clinebot/accounts/history` and a new History view in the accounts section.
- Routing events cover new session assignments, pinned overrides, model routes and mid-session failover.

## [0.6.10] - 2026-10-21

### Added
- **Per-account analytics**: the analytics group selector now includes Accounts, and Settings → ClineBot → Stats shows the top accounts by token usage with requests, tokens and estimated cost.
- **Cache savings**: cache-read savings versus the normal input rate are recorded per request and shown as a total in analytics and the settings stats summary.

## [0.6.9] - 2026-10-21

### Added
- **Public price sync**: Settings → ClineBot → Models & context can download the public models.dev catalog once, cache it at `priceCatalogPath`, and use it for composer/analytics estimates. Manual `priceOverrides` always win; prices synced from the catalog are marked `public` instead of the local heuristic.
- New `priceCatalogUrl` and `priceCatalogPath` settings, plus `POST /dsh-clinebot/prices/sync`.

## [0.6.8] - 2026-10-21

### Added
- **Analytics export**: JSON and CSV download links are available directly from the analytics panel, using the existing `/stats/export` endpoint.
- **Locale audit regression test**: checks that both dictionaries stay aligned and that no unused locale keys accumulate.

## [0.6.7] - 2026-10-21

### Added
- **Headless contract test**: boots the plugin without the UI, asserts the `ctx.llm` adapter, config provider entry, HTTP routes and `/cline` command registration, and verifies removed proxy/register routes stay absent.

### Changed
- Removed unused icon cases (`search`, `check`, `trash`, `refresh`, `account`) from the client bundle.

## [0.6.6] - 2026-10-21

### Changed
- **Client bundle compression**: each source module is whitespace-minified with `esbuild` before assembly. `lib/client.js` dropped from 256.7 KB to 202.9 KB while preserving module markers, the DSH loader wrapper and deterministic builds.
- Removed unused server exports/helpers (`isQuotaExceededError`, `getConnection` re-export, unused price/transport/model exports). Added a 220 KiB regression budget test.
- Updated bundle-inspection tests to be whitespace-agnostic.

## [0.6.5] - 2026-10-21

### Added
- **Grouped model table**: Settings now separates `Included in plan`, `Other models` and `Custom models` with per-group counts.
- **Extended `/cline`**: `/cline cost` (`/cline budget`) reports estimated UTC day/month spend and guard state; `/cline usage` falls through to the quota report, which now includes the monthly window.

### Changed
- Headless/web fixture profiles no longer carry the removed `transport` and `proxyMode` fields.

## [0.6.4] - 2026-10-21

### Added
- **Analytics UX**: latency percentiles P50/P95 (compact histograms), a clickable weekday×hour heatmap with cell detail, JSON export at `GET /stats/export?format=json`, and configurable `statsRetentionDays` for day/hour/session telemetry (default 95, 0 keeps everything).
- Retention is exposed in Settings → ClineBot → Advanced and the TUI; JSON export is available beside CSV.

## [0.6.3] - 2026-10-21

### Added
- **Quota forecast**: each 5-hour, weekly and monthly quota row now shows an estimated burn-down (`~2h 15m left`, `holds until reset`, `no usage yet`) based on the current pace and reset time. Forecasts appear in the sidebar and the center-column panel.
- **Budget guard**: optional `dailyBudgetUsd` and `monthlyBudgetUsd` limits (0 disables). The adapter rejects new ClineBot requests with `BUDGET_EXCEEDED` once the local estimated spend for the UTC day/month reaches the limit; both fields are available in Settings → ClineBot → Advanced and the TUI.
- Budget fields are wired through `publicConfig`, and the budget guard is covered by unit/integration tests.

## [0.6.2] - 2026-10-21

### Removed
- **Legacy transport removed**: `transport: "pi-ai"`, `proxyMode`, `lib/proxy-server.js`, `lib/proxy-token.js`, `lib/routes/proxy.js`, the `llm/stream` failover hook and `/register` / `/unregister` routes are gone. ClineBot is adapter-only on `ctx.llm`.
- **Legacy settings surfaces removed**: the transport selector, proxy diagnostics and proxy-mode toggle no longer appear in Settings or the TUI. A one-time cleanup still removes an old `llm-pi-ai.providers.clinebot` entry for users upgrading from 0.6.1.
- **Legacy tests removed**; the adapter/session-router paths remain covered. Final bundle: 248.9 KB.

## [0.6.1] - 2026-10-21

### Fixed
- **ClineBot-only session cost**: the composer now reads the plugin's per-session `bySession` bucket instead of the host's session-wide `tokenUsage`. A conversation that also used OpenCode can no longer inflate the ClineBot estimate.
- **Last request in the tooltip**: each session bucket retains the latest ClineBot request; the native token pill title now shows the ClineBot session cost and the last request cost.
- **Free estimates**: priced requests that cost zero render as `Free` instead of `$0.0000`.

### Added
- `GET /dsh-clinebot/stats/session?sessionId=...` returns the ClineBot-only aggregate for one DSH session, including the last request.

## [0.6.0] - 2026-10-20

### Added
- **Native `ctx.llm` adapter**: `ClineBotAdapter` now owns streaming, model metadata, reasoning effort, pre-first-token account failover, retry policy and provider status. The legacy `llm-pi-ai` provider + loopback proxy is no longer required for chat.
- **Quota panel**: the sidebar opens a center-column `Quota / Analytics` panel through `layout.selectPanel`, with header refresh/close, account tabs, 120s auto-refresh and explicit `no key` / `endpoint unreachable` / `not registered` states. A modal fallback is used when the host panel API is unavailable.
- **Three fixed quota rows**: the sidebar always shows `5-Hour`, `Weekly` and `Monthly` limits with reset countdowns, `—` for unavailable windows and the active account in the tooltip.
- **Analytics v2**: persistent stats now track cache read/write tokens, estimated cost, TTFT, latency and bounded per-session buckets. The panel adds 7/30/90-day ranges, a weekday×hour request heatmap, peak-hour summary, by-hour strip and model filter; `GET /dsh-clinebot/analytics` exposes the aggregates and the store keeps 95 days with best-effort backfill.
- **Native composer cost**: the session estimate is appended to the host token-usage pill (`N tok · Cache hit X% · ≈ $...` / `Free`) instead of a second dock pill; its tooltip breaks down input, output, cache and reasoning tokens. The cost read-out is scoped to ClineBot model selections so OpenCode sessions keep their own provider estimate.
- **Local price table**: `lib/model-prices.js` resolves per-model estimates with user overrides and `estimate` / `override` provenance; `GET /dsh-clinebot/prices` feeds the composer. Unknown models display `unpriced` instead of `$0`.
- **dsh-TUI settings**: `ClineBot` section for API key, base URL, plan filtering, web search, sidebar quota, active account, context window and output cap.
- **Account surface**: live per-account usage, inline rename, clear key, pin/unpin and delete with inline confirmation; `GET /dsh-clinebot/accounts/usage`, `POST /accounts/rename`, `POST /accounts/key/clear`.
- **Calm settings UI**: staged single-save configuration, collapsible groups, SVG stroke icons and native primitives; no emojis in the client bundle. Neutral surfaces, compact tables and 8px progress bars follow the OpenCode provider visual language.
- **Coverage**: 240 tests total (238 pass, 2 platform skips, 0 failures); client bundle 251.8 KB, below the 256 KiB DSH Store limit.

### Changed
- Retargeted to **DSH `0.2.1-rc.2`** (`engines.dsh`) with peer dependencies on `dsh-llm`, `dsh-attachment`, `dsh-credentials`, `dsh-settings`, `dsh-commands` and `dsh-web`.
- New installs default to `transport: "adapter"`. Settings, models and account actions are grouped; model and account ops stay immediate.
- Composer cost now reads the live price endpoint and respects `showComposerCost`; `/stats/export?detailed=1` adds cache, cost, TTFT and latency columns.

### Deprecated
- `transport: "pi-ai"`, `proxyMode`, `lib/proxy-server.js`, `lib/proxy-token.js`, `lib/routes/proxy.js` and the `llm/stream` hook remain for one release as a compatibility fallback. They will be removed in 0.7.0.

## [0.5.33] - 2026-10-19

### Security
- **Proxy Token Isolation from Environment & Child Processes (Issue #247)**:
  - Local proxy bearer authentication token (`CLINEBOT_LOCAL_PROXY_TOKEN`) is now retained strictly in module-private memory and never exported to `process.env`.
  - Added startup and mutation scrubbing to ensure `process.env[CLINEBOT_LOCAL_PROXY_TOKEN]` is deleted immediately.
  - Sanitized child process spawn environment in `lib/updater.js` to ensure the token cannot be inherited by sub-processes.
  - Enforced unified DSH connection authorization gate (`connection.requestRejection`) across `/dsh-clinebot/v1/chat/completions` and `/dsh-clinebot/v1/models` endpoints.

## [0.5.32] - 2026-10-19

### Security
- **API Key Sanitization in Key Auto-Discovery & Import Flow (Issue #246)**:
  - Eliminated raw secret key exposure from `GET /dsh-clinebot/keys/discovered`. Discovered keys are now cached exclusively on the server with a 15-minute TTL under an opaque UUID `id`.
  - Added dedicated server-side import route `POST /dsh-clinebot/keys/discovered/import` that consumes the discovered secret by `id` directly on the server and persists it into DSH Credentials (`saveCredentialKey`) without ever passing secret tokens through client memory, devtools, or network logs.
  - Updated client settings UI to import discovered keys strictly by opaque identifier.

## [0.5.31] - 2026-10-18

### Fixed
- **CI / Host Native Adapter Test (#241)**: Mocked `process.env.CLINEBOT_API_KEY` in `test/settings-service.test.js:638` with guaranteed cleanup, ensuring compatibility with newer `@deepseek-ai/dsh-llm-pi-ai` adapter authentication requirements.
- **DSH Design Token Compliance (#242)**: Replaced hardcoded `#888` fallback with `var(--dsw-alias-label-secondary)` and `rgba(0,0,0,0.15)` with `var(--dsw-elevation-prominent)` in composer cost dock and accounts section.
- **Design Contract Synchronization (#243)**: Updated `docs/design/DESIGN.md` with specifications for `DashboardDialog` modal, `settings.section`, native web search `ClineBotSearchProvider`, and multimodal KV-cache prompt budgeting.
- **Repository Hygiene (#244)**: Pruned obsolete `.tgz` release archives from repository root.

## [0.5.30] - 2026-10-18

### Added
- **Native Web Search Provider (`lib/web-search.js`) (Issue #233)**: Implements `ClineBotSearchProvider` adhering to `ctx.web` interface (`available()`, `search({ query, count, abortSignal })`). Integrates DuckDuckGo Instant Answers API with zero third-party dependencies, controllable via `webSearch` setting.
- **Multimodal Prompt Cache & Payload Budgeting (`lib/multimodal-budget.js`) (Issue #234)**: Optimizes KV-cache prefix stability by offloading historical/seen images into deterministic markdown placeholders `[Image: <digest> (<mime>)]` prior to the latest assistant turn. Enforces `maxPayloadMb` request budgeting.
- **First-Class DSH Settings Section (`settings.section`) (Issue #239, GH #16)**: Moved plugin configuration into a first-class DSH Settings section (id: `dsh-clinebot`, order: 30) peer to General/Models/Plugins, retiring legacy Plugins-page accordion.
- **Quota Modal Dialog (`DashboardDialog`) (Issue #239, GH #16)**: Replaced full center column panel swap with native modal dialog utilizing `@deepseek-ai/dsh-client-ui-primitives` `Modal` (with robust fallback), preserving active chat conversation upon inspection.

### Fixed
- **Boot-Time Styling for Unopened Plugins (Issue #239, GH #16)**: Synchronously injects CSS stylesheet at the start of `apply()` so `sidebar.footer.action` and composer docks render properly styled on host startup without requiring visiting settings.
- **Sidebar Quota Toggle (`showSidebarQuota`) (Issue #239, GH #16)**: Fixed `useConfigFormsSnapshot` to return snapshot object instead of status string, allowing users to cleanly hide the sidebar quota meter.
- **Isolated Footer Stacking Selector (Issue #239, GH #16)**: Scoped footer action flex-direction styling with `:has(.cb-foot), :has(.cb-railButton)` to eliminate cross-plugin host layout interference.

## [0.5.29] - 2026-10-17

### Added
- **Composer Session Cost Widget (`conversation.composer.dock` slot) (Issue #231)**: Added live token & cost indicator pill inside the chat composer dock. Displays real-time estimated dollar cost (`≈ $0.00X`) and token volume (prompt, completion, reasoning) with an interactive popover showing full pricing breakdown.
- **Local Key Auto-Discovery (`lib/key-discovery.js`) (Issue #232)**: Automatically scans local Cline CLI configuration (`~/.cline/`, `~/.config/cline/`, `~/.cline.json`), VS Code and Cursor extension storage (`saoudrizwan.claude-dev`), and environment variables (`CLINE_API_KEY`, `CLINEPASS_API_KEY`) to discover existing keys.
- **Discovered Keys API & Import UI (Issue #232)**: Added endpoint `GET /dsh-clinebot/keys/discovered` with secure secret masking and one-click import banner in `AccountsSection` to seamlessly add discovered keys into the DSH credentials and accounts pool.

## [0.5.28] - 2026-10-17

### Added
- **Sidebar Quota Meter (`sidebar.footer.action` slot) (Issue #229)**: Added live subscription quota indicator in DSH sidebar footer right above Settings. Supports collapsed rail mode with 20px dynamic circular ring (`MiniRing`) and wide mode with plan name (`ClinePass Pro`), rolling 5h quota progress bar, and percentage used.
- **Center-Column Dashboard Overlay (`main` slot) (Issue #229)**: Registered full overlay dashboard under key `clinebot-dashboard`, providing detailed view of 5-hour and weekly quota rolling windows, reset countdown timers, active account pool routing mode, and a close button (`×`) that restores the current chat view without page reload.
- **Native Models Provider Card (`settings.models.provider-card` slot) (Issue #230)**: Added native provider card registered under `clinebot` and `llm-clinebot` on DSH Settings -> Models page, featuring connection status badges, quick API key input and save into DSH credentials, active model count, and direct navigation to full ClineBot settings.
- **Sidebar Quota Toggle (`showSidebarQuota`) (Issue #229)**: Added volatile config field and settings toggle (default `true`) allowing users to easily enable or disable the sidebar quota meter.

## [0.5.27] - 2026-10-17

### Added
- **Visible Models Multi-Select (`visibleModels`) (Issue #228)**: Users can now select an exact subset of models to expose in the DSH chat model picker. Includes search filtering, quick-select buttons (*All*, *Plan only*, *Clean stale*), and badge indicators for genuine context window and max output limits.
- **Subscription Plan Auto-Filtering (`filterModelsByPlan`) (Issue #228)**: Added toggle to automatically hide models that are not included in the active Cline account's subscription tier, preventing request failures due to tier mismatch.
- **Visible Models API Endpoint (Issue #228)**: Added `POST /dsh-clinebot/models/visible` for updating visible model selections with input validation.

### Changed
- **Genuine Creator Limits Default (Issue #228)**: `createCuratedModel` now defaults context window and max tokens directly to genuine vendor factory limits (`origCtx` / `origMax`) instead of legacy hardcoded 128k/8k limits.

## [0.5.26] - 2026-10-17

### Fixed
- **Authentic Factory Limits for DeepSeek V4 Series (Issue #226, GH #15)**: Fixed authentic factory creator specifications (`mode: 'all-original'`) for all models in the DeepSeek V4 series (`deepseek-v4`, `deepseek-v4-pro`, `deepseek-v4.1`, `deepseek-v41`, `deepseek-v4.1-flash`). Output ceiling (`originalMaxTokens`) is now correctly set to the authentic 384,000 tokens (384K) instead of 65,536, and context length (`originalContextLength`) for `deepseek-v4-pro` is now correctly set to 1,000,000 tokens (1M) instead of falling back to legacy V3 limits (128K / 16.4K).

## [0.5.25] - 2026-10-16

### Fixed
- **Subscription Plan Model Synchronization & Default Model Migration (Issue #224, GH #14)**: Updated canonical default model identifier and baseline catalog entry to `cline-pass/deepseek-v4.1-flash` (`DeepSeek V4.1 Flash`), matching upstream ClinePass plan changes. Added automatic silent migration for legacy `cline-pass/deepseek-v4-flash` in `OBSOLETE_MODEL_ID_MAP` and `publicConfig` (`defaultModel`, `disabledModels`, `enabledModels`), eliminating false-positive `Configured default model ... is not available in your active plan` warning banners. Updated `parsePlanIncludedModels` to resolve both legacy and modern plan model feature strings with model deduplication.

## [0.5.24] - 2026-10-13

### Security
- **Settings & Updater Authentication Boundary (Issue #222)**: Integrated `getConnection(ctx)` and delegated request verification to DSH core service `connection.requestRejection(request)`. When accessed across LAN bridges or reverse-proxies, unauthenticated requests lacking DSH session authentication are rejected with HTTP 401/403 fail-closed, preventing unauthorized credential modification (`/save-key`), account pool manipulation, model toggling, or telemetry resets from LAN clients.

## [0.5.23] - 2026-10-13

### Removed
- **Dead Exports & Helper Hygiene (Issue #220)**: Removed unused `getOrStartProxyPort` export from `lib/proxy-server.js` and unused cursor helper exports `getRoundRobinCursor` and `resetRoundRobinCursor` from `lib/session-router.js`. Internal round-robin cursor rotation and lifecycle resets remain fully operational.

## [0.5.22] - 2026-10-13

### Added
- **Per-Model Account Routing (`modelRoutes`) (Issue #218)**: Map specific models or patterns to dedicated accounts in the pool (e.g. `deepseek-v4-pro -> KEY_PRO`) with automatic graceful fallback when the assigned account is in cooldown or unavailable. Added dedicated management UI in Accounts tab with route badges and model selector.
- **Reasoning Tokens & Detailed Telemetry (`reasoningTokens`, CSV Export) (Issue #218)**: Full tracking of reasoning tokens (`reasoning_tokens`, `completion_tokens_details.reasoning_tokens`) across streaming SSE and non-streaming proxy responses in totals, byModel, and byDay dimensions. Added `GET /dsh-clinebot/stats/export` for complete CSV export and added reasoning token breakdown to Settings stats overview and `/cline stats`.
- **Model Speed Benchmark / TTFT Latency Probe (Issue #218)**: Added `POST /dsh-clinebot/models/probe` endpoint to benchmark real TTFT latency for any specific model on demand with visual latency badges and trigger buttons in the Models table.
- **Chat UX & `/cline` Enhancements (Issue #218)**: Added `/cline account <KEY_NAME>` and `/cline use <KEY_NAME>` aliases to switch active account directly from chat, enabled `/cline ping [model]` to probe specific model latency, and added reasoning tokens breakdown to `/cline stats`.

## [0.5.21] - 2026-10-12

### Added
- **Configurable Model Max Output Tokens (maxTokens) & Form Controls (Issue #216, GH #13)**: Exposed editable `maxTokens` (Max Output Tokens) in the Models settings UI alongside context window, complete with preset Default/Original buttons, input controls, and badge status displays. Added context length and max output token configuration fields to the Custom Models form.
- **Wildcard Override Defaults and Apply-to-All Action (Issue #216, GH #13)**: Implemented wildcard model context override (`modelId: '*'`) in `getAllModels` and an "All" action in the settings UI calling `/dsh-clinebot/models/context` (`mode: 'apply-all'`) to batch-apply preferred context window and max output tokens across all models.
- **Authentic Vendor Model Limits (Issue #216, GH #13)**: Added accurate `originalMaxTokens` specifications across models (Qwen 131072, GLM 128000, MiniMax 128000, Kimi 65536, DeepSeek-V4.1 65536, MiMo 16384) and updated original context windows for DeepSeek-V4.1 and GLM-5.3.

### Fixed
- **Preservation of Manual Provider Token Limits Across Sync (Issue #216, GH #13)**: `buildPiAiProvider` and `upsertPiAiProvider` now query existing provider models from `llm-pi-ai.providers.clinebot.models` and preserve user edits to `contextWindow` and `maxTokens` during dynamic catalog synchronization when not explicitly overridden by plugin configuration.
- **Context Override Detection for Output Limits (Issue #216, GH #13)**: Updated `isContextOverridden` calculation to consider custom `maxTokens` deviations (`activeMaxTokens !== defaultMaxTokens`), properly reflecting override badges in the UI.

## [0.5.20] - 2026-10-11

### Fixed
- **Local ESLint Binary Execution and devDependencies Enforcement (Issue #214)**: Added `eslint` (`^9.39.5`) to `devDependencies` in `package.json` and committed `package-lock.json`. Updated `scripts/build-client.js` to strictly enforce local binary execution (`node_modules/.bin/eslint`) and immediately abort with exit code 1 if `eslint` is missing, preventing silent bypass of `no-undef` validation on fresh clones and CI environments. Added automated decomposition test in `test/decomposition.test.js` validating local `eslint` presence and zero `no-undef` violations.

## [0.5.19] - 2026-10-07

### Added
- **Multi-Account Round-Robin Pool Mode (Issue #211)**: Added `accountMode` configuration setting (`least_used` | `round_robin`, default `least_used`) in schema, public config, and DSH settings API. Implemented sequential round-robin candidate rotation in `session-router.js` (`getNextRoundRobinAccount`) and active account rotation in `account-pool.js` (`rotateToNextAccount`), automatically skipping accounts in active cooldown. Added UI strategy selector button group in `AccountsSection` with canonical DSH core tokens and full English/Chinese localization.
- **Pre-First-Token Failover Contract (Issue #212)**: In transparent loopback proxy (`/dsh-clinebot/v1/chat/completions`), response headers (`HTTP 200`, `Content-Type: text/event-stream`, `flushHeaders`) are now committed to the client only after receiving the first valid token chunk. Any upstream failure prior to the first token (HTTP 429, 402, 5xx, 401/403, TTFT timeout, connection reset, or early JSON error payload in 200 OK stream) triggers immediate cooldown and seamless failover to the next candidate account in the pool without exposing errors to the client. Non-streaming requests similarly enforce deadline and failover on body read errors before committing client response.

## [0.5.18] - 2026-10-06

### Fixed
- **Canonical Core CSS Theme Tokens Replacement (Issue #204)**: Replaced 6 non-existent legacy theme tokens across `src/client/` (`state-warning-primary`, `state-brand-primary`, `bg-hover`, `border`, `bg-layer-4`, `status-danger`) with canonical DSH 0.2.0-rc.2 core alias tokens (`state-warn-primary`, `brand-primary`, `interactive-bg-hover`, `border-l2`, `state-error-primary`), restoring color accents to warning badges, progress bars, warning banners, input focus states, button hover states, and critical quota warnings. Added automated test verifying all `--dsw-alias-*` tokens against canonical core allowlist.
- **Client Fetch Abort Timeout Protection (Issue #205)**: Implemented modular client helper `fetchWithTimeout(url, opts, ms = 30000)` using `AbortController` in `src/client/api.js`. Wrapped all 18 client-side `fetch` calls in `src/client/settings-page.js` to prevent infinite loading/busy button lockups on unresponsive networks or stalled endpoints, unlocking UI states after 30 seconds with informative timeout messaging.
- **Explicit Warning and Local Fallback for Missing ESLint (Issue #206)**: Updated `scripts/build-client.js` to look for local `node_modules/.bin/eslint` before fallback and emit an explicit stdout warning when eslint is not installed rather than silently suppressing ENOENT. Added `AbortController` to global identifier declarations.
- **Build Drift Verification via --check Flag (Issue #207)**: Added `--check` mode to `scripts/build-client.js` to verify in memory whether `lib/client.js` is in sync with `src/client/` source modules without rewriting the bundle. Integrated `--check` validation into `test/decomposition.test.js` to prevent uncommitted client bundle drift.
- **Strict Canonical Row Slot Key Registration (Issue #208)**: Removed redundant loop in `src/client/entry.js` registering inert legacy key `dsh-clinebot#dsh-clinebot`. Retained strictly canonical row seat registration under `ROW_CONFIG_KEY` (`@goodandready/dsh-clinebot#dsh-clinebot`).
- **Locale Dictionary Registration Error Logging (Issue #209)**: In `src/client/entry.js`, added explicit `console.warn` diagnostics reporting namespace and locale details upon `ctx.locale.register` failure instead of silently swallowing dictionary errors.

## [0.5.17] - 2026-10-05

### Fixed
- **Cosmokit Volatile Getters Unwrapping in Live Config (Issues #194, #200)**: Resolved issue where `live()` returned raw Cosmokit `Volatile` `{ get }` object boxes for volatile schema fields, causing downstream boolean checks (such as `!pub.enabled` in `syncProviderState`) to always evaluate as truthy objects regardless of actual boolean value. Fully unwrapped `live()` return values via `plainConfig(Config(plainConfig(...)))` and guaranteed robust fallback defaults when `apply()` receives null/undefined config.
- **Proxy Body Read Timeout & Payload Size Bounds (Issues #198, #202)**: Switched non-streaming upstream body read timeouts from `streamIdleTimeoutMs` (30s) to `bodyTimeoutMs = Math.max(50, Number(pub.timeoutMs) || 15000)`. Added strict guard against unbounded payload responses (`MAX_BODY_BYTES = 10 * 1024 * 1024`) returning 502 Bad Gateway if upstream response exceeds 10MB.
- **Dead Configuration Keys & Timeout Cleanup (Issue #197)**: Removed non-existent configuration keys (`streamTotalTimeoutMs`, `connectTimeoutMs`, `idleTimeoutMs`) from `lib/routes/proxy.js` and eliminated dead timer logic.
- **DSH Non-Existent Service API Calls Removal (Issue #199)**: Removed dead `settings?.get` and `settingsApi.watch` calls on DSH services that lack those methods.
- **Corrupted Stats Backup Pruning (Issue #201)**: Added automatic rotation and pruning for `.corrupt.*` backup files in `lib/stats-storage.js`, retaining at most the 3 latest diagnostic copies to prevent unbounded disk usage.
- **Version Literals & Slash Command Cleanup (Issue #202)**: Synchronized hardcoded fallback version literals to `'0.5.17'`, cleaned up unused `invocation` argument in `slash-command.js`, and updated fallback port detection (`ctx?.webServer?.port || ctx?.get?.('webServer')?.port || process.env.PORT || 3080`).

## [0.5.16] - 2026-10-04

### Fixed
- **Dedicated Loopback Proxy Server & DSH Desktop 2.x Compatibility (Issues GH #12, #195)**: Resolved issue where `DesktopWebServer` on DSH Desktop 2.x in advanced shell mode rejected all internal loopback requests from the Node.js host process with HTTP 403 `forbidden` (lacking `x-dsh-desktop-renderer`). Decoupled proxy execution by spinning up an isolated dedicated HTTP loopback server listening on `127.0.0.1` (ephemeral port), completely bypassing host route fencing and restoring transparent proxy routing, multi-account failover, and telemetry on Desktop installations.
- **Desktop Fence Self-Detection & Direct Upstream Fallback (Issues GH #12, #195)**: Added `detectHostWebServerFence` probe that detects `DesktopWebServer` 403 `forbidden` signatures on host ports; automatically falls back to direct upstream endpoint (`baseUrl`) if the dedicated loopback server is unavailable or fails to bind, guaranteeing requests never stall with `AUTH 403`.
- **Proxy Mode UI Toggle in Diagnostics Section (Issues GH #12, #195)**: Added an explicit user-facing toggle in the Diagnostics & Auto-Registration settings card (`src/client/components/diag-section.js`) allowing users to easily switch between Transparent Loopback Proxy Mode (failover & telemetry) and Direct Mode (direct upstream connection) directly from the Web & Desktop UI.

## [0.5.15] - 2026-10-02

### Fixed
- **Atomic Catalog Snapshot Reset on Settings Persistence (Issue #192)**: In `settingsApi.update` and `settingsApi.replace`, defer invalidating the verified model catalog snapshot (`resetCatalogSnapshot()`) and updating `lastCatalogIdentity` until after persistence to the DSH settings service completes successfully. If settings persistence fails (e.g. revision conflict or rejection), local in-memory dynamic models and plan synchronization timestamp are strictly preserved, preventing catalog loss when endpoint and credentials remain unchanged.

## [0.5.14] - 2026-10-02

### Fixed
- **Catalog Identity Lifecycle on Endpoint & Primary Credential Switch (Issue #168)**: Unified catalog invalidation under an identity contract: the verified catalog and plan synchronization timestamp strictly belong to the identity tuple (`baseUrl::activeAccount::apiKeyEnv`). Changing primary credential reference (`apiKeyEnv`) or provider endpoint (`baseUrl`) — via native Cosmokit volatile updates or `PUT /dsh-clinebot/config` — immediately resets `dynamicModels = []`, `planSyncedAt = 0`, and purges both usage and probe caches (`clearUsageCache()`, `clearProbeCache()`), preventing foreign or unverified model snapshots from persisting across endpoint or credential changes.

## [0.5.13] - 2026-10-02

### Fixed
- **Native Volatile Account Switch Catalog & Plan Reset (Issue #168)**: In `loader/volatile-update`, actively detect when `activeAccount` changes via native Cosmokit volatile settings, resetting `dynamicModels = []`, `planSyncedAt = 0`, and clearing usage and probe caches (`clearUsageCache()`, `clearProbeCache()`) to guarantee stale catalogs from previous accounts are never marked verified.
- **Account Deletion Rollback Automatic Mode Preservation (Issue #187)**: Ensure surgical rollback of account deletion in `lib/routes/accounts.js` unconditionally preserves live `fresh.activeAccount`, preventing unintended restoration of deleted accounts or overriding concurrent selections of automatic mode (`activeAccount: ""`).

## [0.5.12] - 2026-10-02

### Fixed
- **Credential Ownership Enforcement on Deletion Retry (Issue #155)**: Reject deletion of unowned or non-existent credentials with HTTP 404 and zero calls to the credentials store, preventing unconfirmed secrets deletion. Retries of previously failed secret cleanups are explicitly tracked in-memory to safely allow recovery without exposing arbitrary secret deletion.
- **Catalog Lifecycle Across All Account Switch Paths (Issue #168)**: Reset dynamic model catalog (`dynamicModels: []`) and plan synchronization state (`planSyncedAt: 0`) uniformly across slash-command switches (`/cline switch`), automatic account pool rotations, and manual configuration updates, preventing stale or cross-account models from being considered verified.
- **Rollback Concurrency & Active Account Selection Preservation (Issue #187)**: Ensure transactional account deletion rollback does not overwrite concurrent changes to `activeAccount`. Only restore the deleted account as active if no concurrent change has occurred, preserving external selection alongside other settings.
- **Test Hardening & Multi-Environment Portability (Issue #173)**: Hardened regression tests to detect surviving descendants across parent exits under genuine failure conditions, updated account deletion tests to assert honest partial state (`partial: true`), and replaced hardcoded path references with dynamic DSH adapter discovery and graceful skips across diverse environments.

## [0.5.11] - 2026-10-01

### Fixed
- **Dynamic Stats Storage Switching & Counter Preservation (Issue #158)**: Flushes and synchronizes in-memory metrics before switching file storage targets when `statsPath` is updated dynamically, avoiding overwriting accumulated statistics when paths change.
- **Session Affinity Native Transport Bridge via Prompt Cache Key (Issue #163)**: Bridge native DSH `llm-pi-ai` requests to ClineBot sticky sessions by enabling `cacheRetention: 'long'` in the provider contract, and extracting session identifiers from `prompt_cache_key` on the proxy route, maintaining consistent account affinity across turns.
- **Catalog Lifecycle & Cache Identity Isolation (Issue #168)**: Isolated disk model cache records by specific account and endpoint scopes, clearing dynamic model cache and sync timestamps on active account switch, and reporting `planSynced: false` when offline cached plans cannot be actively verified against the provider.
- **Updater Process Group Escalation on Parent Exit (Issue #172)**: Ensured process group supervision continues after parent SIGTERM exit in `updater.js`, checking `isProcessGroupAlive(child.pid)` and escalating to SIGKILL across the detached process group (`-child.pid`) to eliminate lingering background processes.
- **Transactional Account Delete Surgical Rollback & Retry (Issues #184, #187)**: Replaced full-config rollback with surgical restoration of removed accounts into fresh live configuration on secret deletion failure, preserving concurrent settings updates. Exposed partial deletion state (`partial: true`) and allowed safe retry of credential cleanup without HTTP 404 errors.
- **DESIGN Contract Alignment with Native Runtime Contracts (Issue #177)**: Synchronized `docs/design/DESIGN.md` with active implementation: documented native DSH transport bridge, dynamic catalog lifecycle, updater process group cleanup, and dynamic stats storage switching.
- **Regression & Hardening Test Coverage (Issue #173)**: Added regression tests for dynamic stats switching, shifting quota session stickiness, process group lifecycle escalation on parent SIGTERM, and transactional partial account deletion and retry.

## [0.5.10] - 2026-10-01

### Fixed
- **Native Cosmokit Volatile Box & Proxy Target Preservation (Issues #157, #173)**: Preserved native Cosmokit `{ get }` volatile references without scalar overwrites during config mutations, and ensured extensible proxy targets for frozen configurations to prevent `TypeError: 'ownKeys' on proxy` invariants.
- **In-Memory Stats Retention Across Config Updates (Issue #158)**: Retained unwritten in-memory metrics across unrelated configuration saves (`PUT /config`) without reloading from disk or dropping unpersisted counters. Flushes pending metrics before switching storage paths when `statsPath` changes.
- **Account Pool Least-Used Routing on Empty Active Account (Issue #162)**: Allowed automatic least-used quota routing when `activeAccount` is set to an empty string or `"auto"`, preventing unintended pinning of the primary default account.
- **Native DSH Provider Compatibility Flag Normalization (Issue #163)**: Removed obsolete session affinity compatibility flags (`sendSessionAffinityHeaders`, `sessionAffinityFormat`) rejected by native DSH `llm-pi-ai`, restoring clean catalog registration and model resolution.
- **Disk Models Cache Isolation by Account & Endpoint (Issue #168)**: Keyed on-disk models cache (`saveModelsDiskCache`/`loadModelsDiskCache`) to specific account and endpoint identities, preventing cross-account model pollution and false `planSynced: true` indications in offline mode.
- **Process Group Termination & Zombie Prevention in Updater (Issue #172)**: Spanned updater processes with `detached: true` on POSIX, transmitting `SIGTERM` and `SIGKILL` across the entire process group (`-child.pid`) on timeout to guarantee complete termination of spawned child/grandchild processes and prompt lock release.
- **Session Router Bounded Memory Capacity on Manual Pin (Issue #183)**: Enforced strict capacity bounds (`MAX_SESSIONS = 1000`) on manual pin branches in `resolveSessionAccount`, ensuring LRU eviction and preventing unbounded memory growth.
- **Transactional Account Deletion & Secret Preservation (Issue #184)**: Persisted configuration updates prior to unsetting credentials in `handleDeleteAccount`, preventing irrevocable API key loss if settings persistence fails, and rolling back settings on credential deletion failures.
- **Non-Stream Proxy Response Body Deadline & Fail-Closed Error Handling (Issue #185)**: Wrapped non-streaming proxy response body reading in a `Promise.race` deadline bounded by `streamIdleTimeoutMs`, aborting upstream requests and returning HTTP 504 Gateway Timeout or 502 Bad Gateway with error metrics on stalls or socket drops instead of false HTTP 200 `{}`.
- **Localized Quota Countdown & Duplicate Chinese Reset Label Elimination (Issue #175)**: Added localized `quota.resetting` keys in `zh` ("正在重置") and `en` ("Resetting…") and handled resetting countdown states cleanly in `makeT` and `ProgressBar`, eliminating awkward "resetting后重置" strings.
- **Documentation & DESIGN Contract Alignment (Issue #177)**: Removed obsolete `settings.yaml` references across all documentation, updated runtime defaults (`cline-pass/deepseek-v4-flash`, timeouts 15s/25s/30s), documented 256 KiB control vs 64 MiB proxy body limits, and documented auto-routing policies.
- **Native DSH Adapter Integration Test Coverage (Issue #173)**: Added regression and integration tests verifying native DSH `llm-pi-ai` provider registration without `catalogError` and validating reactive volatile schema behavior.

## [0.5.9] - 2026-10-01

### Fixed
- **Updater Timeout Exit & SIGKILL Escalation (Issue #172)**: Ensured `installExact` child process cleanup waits for the operating system process to fully terminate via `exit`/`close` events before releasing profile locks or rejecting update promises. On timeout, sends `SIGTERM`, waits for a grace period, and escalates to `SIGKILL` for stubborn subprocesses.
- **Proxy Client Disconnection SSE Abort Fixture (Issue #173)**: Validated client disconnection handling against a real Node.js loopback HTTP fixture with client TCP stream destruction, asserting upstream `reader.cancel()` and fetch `signal.aborted` without relying exclusively on synthetic mocks.
- **Dependency Manifest & Lockfile Synchronization (Issue #174)**: Regenerated `package-lock.json` via clean npm resolution for all 21 dependencies to ensure deterministic, clean `npm ci` builds across environments, while maintaining proper exclusion of the lockfile from package archives.
- **UI Locale Key Completeness & Reasoning/Quota Strings (Issue #175)**: Resolved missing locale keys across `en` and `zh` dictionaries for structured quota countdowns/warnings, reasoning tags and effort selectors, capability badges, smoke test diagnostic outputs, and ErrorBoundary alerts. Added regression test asserting 100% dictionary completeness and symmetry for client `t()` calls.
- **Update Check State Machine & Error Handling (Issue #176)**: Implemented explicit update state machine (`idle`, `checking`, `current`, `available`, `error`) in `UpdateBanner` and `settings-page.js`. Eliminated false "✓ Up to date" status indicators on failed network checks or when `latestCheckFailed: true`, and added retry action.
- **Documentation & Design Contract Modernization (Issue #177)**: Synchronized `README.md`, `README.ru.md`, `README.zh.md`, and `docs/design/DESIGN.md` with active runtime contracts: documented dynamic subscription catalog, custom models, active configuration schema (`disabledModels`, `proxyMode`, `accounts`), corrected route prefixes (`/dsh-clinebot/*`), and documented all 4 registered UI seats and release testing workflows.

## [0.5.8] - 2026-09-30

### Fixed
- **Settings PUT Method & Form Error Recovery (Issue #156)**: Fixed `handleConfigPatch` in settings UI client to use `PUT /config` conforming to API routes and preserve unsaved form drafts on server errors.
- **Client Telemetry Wire Envelope Normalization (Issue #159)**: Fixed `statsSummary` in status payload to align with persistent storage format and accurately display model token consumption and totals.
- **Deduplication of Proxy & LLM Stream Telemetry (Issue #160)**: Avoided double-counting tokens and latency when requests pass through loopback proxy into `llm/stream`.
- **Proxy Error Mapping & 429 Header Preservation (Issue #166)**: Differentiated network unreachable/ECONNREFUSED errors as HTTP 502 Bad Gateway instead of false 429, and preserved upstream `Retry-After` headers.
- **Fetch Response Body Disposal Before Retry (Issue #167)**: Explicitly cancelled upstream HTTP response bodies before triggering retry or account failover on rate-limited or error attempts.
- **Dynamic Models Catalog Synchronization (Issue #168)**: Pruned deleted upstream models and reconciled metadata diffs on subscription plan updates using `isCatalogDifferent`.
- **Collision-Free Opaque Usage Cache Key (Issue #169)**: Replaced 8-character key suffix with SHA-256 hash of `baseUrl` and full API key to prevent cross-account cache collisions and protect key secrecy.
- **Custom Models Resolution Across Routes & Slash Commands (Issue #170)**: Forwarded user-defined custom models through catalog lookup, validation, `/cline test`, `/cline models`, and context configuration routes.
- **Local Proxy Bearer Token Redaction in Provider Settings (Issue #171)**: Omitted plaintext local proxy token from pi-ai provider descriptor and settings mutation payload, resolving authentication strictly through credential references.

## [0.5.7] - 2026-09-30

### Fixed
- **Active Account Pinning & Account Identity Unification (Issue #161)**: Resolved issue where proxy router ignored manually pinned active account and routed requests to secondary keys. Unified account identification across `id`, `apiKeyEnv`, and `label` in session routing, round-robin fallback, and cooldown tracking.
- **Account Pool Quota Metadata Enrichment (Issue #162)**: Provided real-time quota window utilization metadata (`remainingPercent`, `percentUsed`, `resetsAt`) to least-used account routing strategy. Handled unknown/unprobed quotas safely to prevent routing bias towards exhausted accounts.
- **Pi-AI Provider Session Affinity Header Propagation (Issue #163)**: Enabled `sendSessionAffinityHeaders: true` and `sessionAffinityFormat: 'openrouter'` in `@earendil-works/pi-ai` provider and model compatibility options. Expanded proxy session identification to extract session IDs from `x-session-id`, `x-dsh-session-id`, `session-id`, `x-session-affinity`, and client body parameters, preserving conversation affinity.
- **Client SSE Disconnection Upstream Abort (Issue #164)**: Monitored client response `close` events during streaming. Aborts upstream fetch and cancels ReadableStream reader immediately when a client disconnects prematurely, avoiding resource waste and orphaned upstream requests. Guarded writes and cleaned up listeners reliably.
- **Decoupled Connect Timeout & Streaming Idle Watchdog (Issue #165)**: Separated initial HTTP connect / header timeout (`connectTimeoutMs`, default 15s) from active streaming idle timeout (`streamIdleTimeoutMs`, default 30s). Prevented healthy long SSE streams from being cut off by monolithic timeouts. Added rearmable idle watchdog that signals client errors on stalls and accurately accounts failed streams with `isError: true` in token analytics instead of false successes.

## [0.5.6] - 2026-09-30

### Security
- **Credential Deletion Scope Enforcement (Issue #155)**: Restricted credential deletion on `DELETE /dsh-clinebot/accounts` and `POST /dsh-clinebot/accounts/delete` strictly to configured secondary accounts matching `^CLINEBOT_API_KEY(_[A-Z0-9]+)?$`. Prohibited deletion of the primary account. Unconfigured or invalid keys receive HTTP 400/404 without calling credentials store. Credential deletion errors return HTTP 500.

### Fixed
- **Atomic Settings Persistence & Volatile Lifecycle (Issue #157)**: Re-architected `settingsApi.replace` and `settingsApi.update` to persist changes via DSH `SettingsForms` *before* mutating live state. If settings service is unavailable or non-writable, explicit errors are thrown. Mutating in-memory configuration now preserves dynamic Volatile references and getters across updates without severance.
- **Cold Start Persistent Stats Loading & Flush on Dispose (Issue #158)**: Connected `loadStats(statsPath)` to plugin startup lifecycle in `apply()`, preventing cold starts from overwriting historical token metrics with empty counters. Added `flushStats()` effect hook on plugin disposal and automatic corrupted file preservation (`*.corrupt.<timestamp>`) for diagnostics.

## [0.5.5] - 2026-09-30

### Fixed
- **Volatile Boxes Unwrapping in Config Validation (Issue #153)**: Corrected deep unwrapping of Schemastery Volatile boxes and getters when passing dynamic configuration objects through `Config()` validation, preventing schema validation failures.

## [0.5.3] - 2026-09-28

### Fixed
- **Proxy Token Routing via DSH llm-pi-ai & Dual Bearer Auth (Issue #150, GitHub #11)**: In `@deepseek-ai/dsh-llm-pi-ai@0.1.7-rc.2`, the streaming runner (`streamWithSnapshot`) resolves request authorization strictly from `profile.apiKeyEnv` and completely ignores the literal `apiKey` field in the provider descriptor. When `proxyMode` is active, `upsertPiAiProvider` now correctly registers `apiKeyEnv: LOCAL_PROXY_KEY_ENV` (`CLINEBOT_LOCAL_PROXY_TOKEN`), while `lib/proxy-token.js` populates the credential store with the generated token value. In addition, `isAuthorizedProxyRequest` now accepts requests authenticated with either `CLINEBOT_LOCAL_PROXY_TOKEN` or any valid account key configured in the active account pool, ensuring uninterrupted communication across streaming, non-streaming, and diagnostic invocations without HTTP 401 Unauthorized rejections.

## [0.5.2] - 2026-09-28

### Security
- **Proxy Endpoints Local Bearer Auth & CSRF Protection (Issue #145)**: Secured OpenAI-compatible proxy routes (`/dsh-clinebot/v1/chat/completions` and `/dsh-clinebot/v1/models`) by generating a unique local proxy token (`CLINEBOT_LOCAL_PROXY_TOKEN`) passed as `apiKey` to the DSH provider. Requests missing or with invalid Bearer tokens receive HTTP 401 Unauthorized. Incoming browser requests containing `Origin` or `Sec-Fetch-Site: cross-site|same-site` are rejected with HTTP 403 Forbidden to protect against LAN abuse and cross-site request forgery.

### Added & Improved
- **Test Suite Isolation Sandbox (Issue #146)**: Introduced `test/_setup.mjs` configuring a dedicated temporary filesystem sandbox for `HOME` and `DSH_HOME` during automated test runs. Updated `lib/stats-storage.js` and `lib/provider-sync.js` to respect `DSH_HOME`. Added protective test verifying real `~/.dsh` files are untouched.
- **Dynamic Proxy User-Agent & Upstream Timeout Failover (Issue #147)**: User-Agent in proxy upstream requests now dynamically reflects the exact package version from `package.json`. Upstream completions use an abort timeout (`AbortSignal.any`); upon timing out, the request automatically rotates to the next available account in the pool, returning HTTP 504 Gateway Timeout if all accounts fail.
- **Self-Updater Concurrency Lock & Argument Cleanup (Issue #148)**: Removed deprecated `--config.minimumReleaseAge=0` flag from `dsh plugin add` invocations. Added `package.json.lock` verification inspecting PID liveness: active installations return HTTP 409 Conflict with PID, while stale locks from terminated processes are cleaned up automatically.

## [0.5.1] - 2026-09-28

### Fixed
- **Host Process Crash on Stats Save (Issue #141, GitHub #9)**: Safely unwrap volatile Schemastery `{ get }` references, getter functions, and non-string inputs in `resolvePath`. Wrapped `saveStatsSync` in `try/catch` inside `queueSaveStats` timer callback to guarantee disk persistence failures never become uncaught exceptions terminating the DSH host process. Updated `lib/index.js` to pass `publicConfig(live()).statsPath`.
- **Large Context / Multimodal Proxy Rejection (Issue #142, GitHub #10)**: Increased request body reading limit on `/dsh-clinebot/v1/chat/completions` from 256 KB to 64 MB, preventing HTTP 400 `"body too large"` errors on long conversational sessions and multimodal requests.
- **Model Cache Path Resolution (Issue #143)**: Added safe volatile reference and getter unwrapping to `resolvePathWithHome` in `lib/provider-sync.js`, preventing `TypeError [ERR_INVALID_ARG_TYPE]` on disk cache operations.

## [0.5.0] - 2026-09-27

### Security
- **Loopback Proxy Access Protection (#133)**: Strictly restricted OpenAI-compatible proxy endpoints (`POST /dsh-clinebot/v1/chat/completions` and `GET /dsh-clinebot/v1/models`) to loopback callers (`127.0.0.1`, `::1`, `localhost`). External network requests are rejected immediately with HTTP 403 Forbidden (`Loopback access only`).

### Added & Improved
- **Session Router Bounded Memory & LRU Eviction (#134)**: Introduced hard session limit `MAX_SESSIONS = 1000` and session expiration TTL `SESSION_TTL_MS = 24h` in `lib/session-router.js`. Prevents unbounded Map growth under high concurrency by pruning expired sessions and evicting least-recently-used sessions.

### Fixed & Cleaned
- **Dead & Test-Only Exports Elimination (#135)**: Pruned dead and internal-only exports across server modules (`USAGE_CACHE_TTL_MS` in `lib/cline-client.js`, `queueSaveStats` in `lib/stats-storage.js`, and `migrateModelId`, `getOriginalModelProvider`, `findModel`, `getDefaultModelIds` in `lib/models.js`), aligning module boundaries with public contract.
- **Design Token Purity in Progress Bar (#136)**: Replaced hardcoded fallback hex `#f87171` in `src/client/progress-bar.js` with semantic design system token `var(--dsw-alias-status-danger)`, eliminating color hardcodes across all client components.
- **Proxy Client Abort Stream Cancellation (#138)**: Connected `req.on('close')` in streaming SSE completions (`POST /dsh-clinebot/v1/chat/completions`) to immediately cancel upstream response reader via `reader.cancel()`, preventing orphaned background inference and quota drain when clients disconnect.
- **Circular Module Dependency Removal (#139)**: Eradicated artificial circular import cycle between `lib/cline-client.js` and `lib/account-pool.js` by removing legacy re-exports from `cline-client.js` and routing consumers directly to `lib/account-pool.js`.
- **Proxy Model Fallback (#140)**: Implemented seamless fallback to `pub.defaultModel` in `/dsh-clinebot/v1/chat/completions` when `model` parameter is omitted, preventing upstream HTTP 400 Bad Request.

## [0.4.8] - 2026-09-27

### Added
- **Transparent Loopback Proxy (#127)**: High-performance streaming proxy endpoints at `/dsh-clinebot/v1/chat/completions` and `/dsh-clinebot/v1/models` compatible with OpenAI spec. Features zero-downtime retry on HTTP 429 before stream commits, live SSE token tracking, and direct binding into DSH `llm-pi-ai` provider.
- **Sticky Session Least-Used Routing (#128)**: Session-aware routing selecting account with maximum quota remaining (`remainingPercent`) at session inception. Pins active session to selected account and triggers seamless failover on quota exhaustion or HTTP 429, with automatic cooldown expiration recovery.
- **Persistent JSON Token Analytics (#129)**: Atomic file-based telemetry storage at `~/.dsh/clinebot-stats.json` tracking cumulative prompt/completion tokens, requests, and rate limits across models and accounts with debounced write operations. Accessible via `GET /dsh-clinebot/stats` and resettable via `POST /dsh-clinebot/stats/reset`.
- **Per-Model Reasoning Effort Defaults & Custom Models (#130)**: Fine-grained `reasoning_effort` defaults (`low`, `medium`, `high`, `max`) per reasoning model in configuration and UI. Added support for user-defined custom models (`config.customModels`) integrated into dynamic catalog.
- **Quota UX & Proactive Monitoring (#131)**: Human-readable reset countdown timer (`formatResetCountdown`) for rolling weekly and monthly quotas, proactive warning banners in settings and progress bars when remaining quota drops below 10%, and monthly billing cycle visibility.

## [0.4.7] - 2026-09-27

### Fixed & Cleaned
- **Unused Imports Elimination (#121)**: Pruned dead imports across `lib/index.js` (`resolveKeyValue`, `smokeChat`, `fetchUsageLimits`, `checkRegisteredInPiAi`, `buildStatus`), `lib/config.js` (`getDefaultModelIds`), and `lib/routes/settings.js` (`isTrustedSettingsRequest`).
- **Design Contract Synchronization (#122)**: Updated `docs/design/DESIGN.md` Section 2.1 and Section 12.2 to accurately reflect DSH 0.1.7 settings architecture (`inject = ['webServer', 'credentials']`, direct `settingsApi` adapter, `docs/plans/` exclusion).
- **Peer Dependencies Alignment (#123)**: Removed obsolete `@deepseek-ai/dsh-settings` from `peerDependencies` in `package.json`, eliminating pnpm peer dependency installation warnings.
- **Repository Hygiene & Service Plans Exclusion (#124)**: Untracked internal implementation plan `docs/plans/13-issues-refactor-plan.md` and added `docs/plans/` to `.gitignore`.
- **Root Artifact Cleanup (#125)**: Removed stale packed `.tgz` archives from DEV root, ensuring clean workspace.

## [0.4.6] - 2026-09-25

### Fixed
- **Obsolete Settings Service Dependency Removal (#119)**: Removed ` settings` from `inject` and eradicated legacy `ctx.inject([settings], ...)` and `sctx.settings.register(...)` calls, adapting to DSH 0.1.7 kernel architecture where the Cordis `settings` service was removed.
- **Config Reader Export (#119)**: Exported `configReader(config)` returning `() => config` to provide standard DSH configuration introspection.
- **Defensive SettingsForms Adapter (#119)**: Implemented lightweight `settingsApi` adapter providing `get()`, `replace()`, `update()`, and `watch()` without declaring `settings` in `inject`, accessing `ctx?.get?.(settings)` defensively.
- **Failover & Settings Regression Tests (#119)**: Added 5 strict DoD regression tests verifying `inject`, absence of `settings.register`, proxy property safety, config reader, and strict proxy boot.

## [0.4.5] - 2026-09-25

### Fixed
- **Obsolete Model ID Migration & Canonical Normalization (#103)**: Automatically migrate historical model identifiers lacking dots (e.g., `deepseek-v41-flash` -> `deepseek-v4.1-flash`, `qwen38-max` -> `qwen3.8-max`, `glm-53` -> `glm-5.3`, `glm-53-flash` -> `glm-5.3-flash`, `muse-spark-13-contributor` -> `muse-spark-1.3-contributor`) across disk cache, DSH settings, and auto-discovery, eliminating stuck legacy IDs.
- **Config Schema Test Assertion for Schemastery 3.18.4 (#112)**: Aligned `test/config-schema.test.js` with Schemastery 3.18.4 volatile getter behavior using `plainConfig(validated).enabled`.
- **UI Color Compliance & Token Hardening (#116)**: Replaced hardcoded `rgba()` fallbacks in `accounts-section.js` and `models-section.js` with canonical DSH `color-mix()` and design tokens.
- **Decomposition Compliance (#117)**: Extracted credentials helpers into `lib/credential-refs.js`, reducing `lib/cline-client.js` from 590 to 511 lines (well below the 600-line ceiling).
- **Client Localization Pruning (#115)**: Removed 6 obsolete dead locale keys from `src/client/locales.js` in both `en` and `zh`.
- **Route Policy & Packaging Contract (#113)**: Documented mandatory «Политика маршрутов» (16 registered endpoints) and «Что публикуется» sections in `docs/design/DESIGN.md`.
- **Visual Verification Evidence (#114)**: Added dual-theme production visual verification artifact `media/visual-verification.png` and embedded under `## Visual verification` in `README.md`.

## [0.4.4] - 2026-09-25

### Added
- **Model Context Customization & Authentic Provider Specs (#110, GitHub #8)**: User-controlled context length configuration allowing custom context windows per model, resetting to gateway defaults (128K/200K), or one-click application of authentic original model specifications (Moonshot Kimi 2M, Alibaba Qwen 1M, MiniMax 1M, Xiaomi MiMo 1M, DeepSeek 128K, Zhipu GLM 128K).
- **Batch Context Controls (#110)**: Global 1-click batch actions in the models management header ("⚡ Original Specs" and "↺ Reset Contexts") to instantly apply or reset context windows across all models simultaneously.
- **Immediate DSH Provider Synchronization (#110)**: Dynamic synchronization of overridden context windows directly to `llm-pi-ai` provider settings, preventing chat sessions from prematurely compacting or truncating context at 128k/200k when larger context is selected.
- **Context Management Endpoint (`POST /dsh-clinebot/models/context`) (#110)**: Full REST route supporting single model updates (`modelId`, `contextLength`, `maxTokens`), single model resets (`reset: true`), batch mode `all-original`, batch mode `all-default`, and array bulk overrides.
- **Interactive UI & Localization (#110)**: Inline context badges, quick edit popover, clean token input, and bilingual English / Chinese localization across all context actions.

## [0.4.3] - 2026-09-24

### Fixed
- **DSH Settings Reload & DataCloneError Normalization (#96)**: Extended `plainConfig` in `lib/config.js` to recursively resolve functional getters (`() => current`), nested volatile getter objects, and arrays before passing configuration to `structuredClone`, completely eliminating `DataCloneError: () => current could not be cloned` during Cordis plugin reload and settings updates.
- **Config Schema Non-Volatile Alignment (#96)**: Removed the `.volatile()` marker from `planSyncedAt`, ensuring that internal synchronization timestamps are preserved as runtime state and not serialized into user settings forms.
- **Boot and Reload Regression Test (#96)**: Added regression tests covering deep functional getter resolution in `plainConfig` and verifying host boot/reload stability with profile-shaped `dynamicModels`.

## [0.4.2] - 2026-09-24

### Fixed
- **Slash Command Plain Text Formatting (#107)**: Eliminated raw markdown formatting (`###`, `**`, backticks) in `/cline` command responses, preventing unrendered markdown clutter in DSH chat `<pre>` blocks.
- **Single-Line Collapsed Summary (#107)**: Added a concise first-line summary strictly `<= 120` characters across all subcommands (`quota`, `models`, `accounts`, `stats`, `test`), displaying cleanly in the collapsed command card without premature line breaks or truncation ellipses.
- **Active Key Name Resolution (#107)**: Fixed `resolveActiveAccountKey` to consistently set both `apiKeyEnv` and `envName` for pooled and default accounts, preventing `Active Key: undefined` in command output and status payloads.

## [0.4.1] - 2026-09-24

### Fixed
- **Slash Command Contract Fix**: Fixed `/cline` slash command handler to strictly adhere to DSH `@deepseek-ai/dsh-commands` runtime `CommandResult` contract `{ kind: 'success', text }` instead of returning raw strings, preventing `TypeError: command "cline" handler must return a CommandResult` in DSH chat.
- **Provider Detection via SettingsForms describe() (#102)**: Updated `checkRegisteredInPiAi` to inspect `settings.describe()` descriptors directly without triggering `TypeError` on missing `get()` method in modern DSH `SettingsForms`. Added safe error absorption for `providers.clinebot` removal when already absent.
- **Model Version Dots Preservation (#103)**: Fixed model parsing to preserve version dot notation (e.g. `claude-3.5-sonnet`, `deepseek-v4.5`), preventing incorrect dot stripping or catalog matching errors.
- **Strict Credential Validation & HTTPS Key Verify (#82)**: Hardened `/save-key` and `/config` to strictly prevent bypassing `apiKeyEnv` naming rules (forbidding arbitrary standard env variables such as `OPENAI_API_KEY`), and enforced HTTPS for `/key/verify` remote endpoints.
- **Settings Rollback & Error Display (#81)**: Implemented optimistic UI rollback and explicit error alert banner when model toggle or settings persistence fails, reloading current server state and properly cleaning up debounced unmount timers.
- **Snapshot Warning Banner & Failover Localization (#104)**: Restored non-blocking warning banner when host `snapshotStatus === 'unavailable'`, and localized `Last failover: ...` via `t('accounts.last_failover')` across English and Chinese locale dictionaries.

### Added
- **Account Pool Form & Management Routes (#88)**: Completed full account pool UI with dedicated "Add Account" form (label, apiKeyEnv with auto-suggestions, secret input with show/hide toggle), account deletion with confirmation, model search input (`modelsSearch`), and category filter tabs (all, chat, coding, reasoning). Registered `POST /dsh-clinebot/accounts` and `POST /dsh-clinebot/accounts/delete` server endpoints.
- **Provider Key Failover Verification (#85)**: Added behavioral test assertions confirming that `rotateToNextAccount` mutates `llm-pi-ai` provider settings with the rotated account's `apiKeyEnv`, and replaced source code string inspection in `settings-service.test.js` with pure behavioral mock tests.
- **Repository Hygiene (#91)**: Pruned obsolete remote tracking branches, confirmed duplicate issue label resolution, and ensured clean working tree.

## [0.4.0] - 2026-09-24

### Added
- **One-Click In-App Updater (#91)**: Self-update companion plugin directly from the DSH settings card or via loopback `POST /dsh-clinebot/update` with rate limiting, package manifest verification, and restart indicators.
- **Real DSH Stream 429 & Quota Failover (#79)**: Intercepts HTTP 429 and quota exhaustion at the `llm/stream` waterfall level, automatically rotating to the next account in the pool with 30s storm protection and immediately synchronizing the provider's `apiKeyEnv` in `llm-pi-ai`.
- **Dynamic Plan Models Discovery (#90)**: Discovers models dynamically from active ClinePass subscription plan via `POST /dsh-clinebot/models/sync`. Removes hardcoded pricing references from UI and settings.
- **Stream Telemetry & Token Tracking (#83)**: Tracks real DSH chat requests through the ClineBot provider, prompt and completion tokens from stream usage chunks, stream latency, and error counts since process startup.
- **Live API Key Verification (#84)**: Direct navigation to `https://app.cline.bot/settings/api-keys` and on-the-fly key verification endpoint `POST /dsh-clinebot/key/verify` displaying account email and subscription plan in the UI.
- **Behavioral Test Suite (#85)**: Comprehensive test suite testing all write endpoints for HTTP 405 Method Not Allowed, HTTP 403 Forbidden on untrusted origins, service error reporting (503), and behavioral execution of all `/cline` slash subcommands.

### Changed
- **Hardened PUT /dsh-clinebot/config (#89)**: Merges from raw `live()`, accepts only known schema fields, strictly rejects unknown properties with 400 Bad Request, rejects deprecated `enabledModels`, and documents HTTP API in README.
- **Cordis 4 Clean apply() Return (#89)**: `apply()` now returns `undefined` to eliminate `TypeError: Invalid effect` in Cordis 4, and dead branches without `ctx.inject` were removed.
- **Strict Credential Naming Pattern (#82)**: Restricts `/dsh-clinebot/save-key` target environment variables strictly to `^CLINEBOT_API_KEY(_[A-Z0-9]+)?$`.
- **Honest Persistence Reporting (#81)**: Write endpoints report honest errors and HTTP 503 when the DSH settings service is unavailable.
- **UI and Locale Refinements (#86, #87, #88)**: Eliminated undeclared `ctx` reference in `PluginCard`, removed dead state loops in `SettingsPage`, corrected layout spacing and badge styling across localized cards.

## [0.3.25] - 2026-09-24

### Fixed

- **SettingsPage "Settings Unavailable" Banner Removal (#96 / GitHub #7)**: Removed the blocking `snapshotStatus === 'unavailable'` render gate in `SettingsPage`. When DSH serves no native settings form or when the page is accessed over non-loopback connections (`persistence === 'memory'`), the page no longer displays the dead-end warning banner and instead smoothly renders its fully functional standalone REST UI from `/dsh-clinebot/status` and `/dsh-clinebot/config`.
- **Modern DSH `SettingsForms` Adapter**: In `lib/index.js`, implemented a robust adapter for modern DSH `SettingsForms` (`svc.replace` / `svc.update` / `svc.describe`). DSH 0.1.7 removed `sctx.settings.register`, which previously caused `PUT /dsh-clinebot/config` to fail with HTTP 503 `settings not ready` and prevented key changes, account switching, and model toggles from persisting to DSH.
- **Volatile Field Projection (`volatileConfig`)**: Marked only user-editable settings as `.volatile()`, leaving internal derived fields (`dynamicModels` and deprecated `enabledModels`) non-volatile. Added `volatileConfig` helper to strip non-volatile fields before passing payloads to `SettingsForms.replace`, preventing DSH from rejecting configuration writes with `Config field is not volatile`.

## [0.3.24] - 2026-09-24

### Fixed

- The settings card opens. Host settings are published as a namespace, copied to plain values before use, and account credential names are read as text, so the form renders instead of a React error.

## [0.3.23] - 2026-09-24

### Fixed
- **React Error #185 Infinite Loop Fix (#74 / GitHub #6)**: Restored stable reference constant `SNAPSHOT_READY` in `SettingsPage.getSnapshot` for `useSyncExternalStore`. Returning an inline object literal caused `Object.is` mismatch on every render, triggering an infinite update depth loop (`Maximum update depth exceeded`). The snapshot fallback now returns frozen `SNAPSHOT_READY`, guaranteeing reference stability while keeping the page unblocked in standalone mode.
- The settings schema marks the user-editable fields volatile, so DSH includes the `dsh-clinebot` namespace and the configuration page is no longer stuck on "host namespace is not ready".
- Nested fields inside an already volatile array stay plain. The plugin copies host volatile references to plain values before `structuredClone`, so startup does not reject the config or fail to clone a getter.
- The configuration page renders its own status payload when the host form snapshot is still loading. A missing host namespace still shows the unavailable banner until that payload arrives.
- Account credential names are read as text. A host volatile reference was sent through as an empty object, and React error #31 replaced the settings card.
- The settings page binds `configForms.get('dsh-clinebot')` on DSH 0.1.7. The removed `settingsScope` and `lanSettings` services are no longer consulted, so the plugin configuration page can render after install.
- `GET /dsh-clinebot/status`, `/config`, `/usage`, and `/auth/status` use the same trusted-request check as the write routes. Usage responses keep the quota fields the card shows and omit the raw provider payload.
- `/cline models` prints the model total in English.

## [0.3.22] - 2026-09-24

### Fixed
- **SettingsPage Crash on Cordis Strict Context (#67 / GitHub #4)**: Fixed unhandled `TypeError: cannot get property "settingsScope" without inject` thrown when accessing `ctx?.settingsScope` under DSH 0.17+ / Cordis v3+ strict proxy contexts. Replaced bare property access with defensive `ctx.get('lanSettings') || ctx.get('settingsScope')` inside `try/catch` across both `settings-page.js` and `entry.js`.
- **Standalone Unblocked UI Rendering**: When `settingsScope` / `lanSettings` service is absent or not injected in the client fiber, `SettingsPage` snapshot now defaults to `{ status: 'ready', view: null }` instead of permanently hanging on `status: 'loading'`. The settings page is entirely functional via its own HTTP REST endpoints (`/dsh-clinebot/status`, `/save-key`, `/models/toggle`, etc.).

## [0.3.21] - 2026-09-23

### Fixed
- **Account Failover Persistence & Cache Invalidation (#61)**: Fixed `rotateToNextAccount` returning `rotated: true` when settings persistence (`settingsApi.replace` or `settings.mutate`) fails. It now returns `{ rotated: false, activeAccount: active, reason: 'failed_to_persist' }` on failure, and defers `clearUsageCache()` and `clearProbeCache()` until settings are confirmed written. This prevents the provider from staying on the previous account while its quota and health telemetry caches are wiped.

## [0.3.20] - 2026-09-23

### Fixed
- **Web Boot Freeze Hotfix (#64 / GitHub #3)**: Removed non-existent `configForms` service from client `inject: ['slots', 'locale']` and cleared `dsh.client.inject: []` in `package.json`. In version 0.3.19, Cordis in the browser hung indefinitely waiting for `configForms`, causing DSH startup to fail with `Failed to load plugins / web boot: 1 entry did not activate / @goodandready/dsh-clinebot: pending (waiting for service: configForms)`.
- **Safe Fallback**: Retained safe optional chaining for settings mirror refresh (`(ctx?.get && ctx.get('lanSettings')) || ctx?.settingsScope`) without introducing hard service dependencies.

## 0.3.19

### Fixed
- Settings no longer wait on the removed settingsScope service. The client uses configForms (#62).

## [0.3.18] - 2026-09-22

### Added
- **Reasoning Effort (思考强度) Selection (#59)**: Enabled reasoning effort selection (`Off` / `Low` / `Medium` / `High` / `Max`) across DSH composer model picker and `dsh-effort-slider` for all supported reasoning models (Qwen 3.7 Max/Plus, MiMo 2.5/Pro, GLM 5.2, Kimi K3, DeepSeek V4 Pro/Flash, MiniMax M3).
- **Protocol Compliance**: Injected `off: null` into wire dictionary and declared `compat: { supportsReasoningEffort: true }` at provider and model levels in accordance with `@earendil-works/pi-ai` protocol specifications.
- **Dynamic Plan Model Reasoning Heuristics**: Added automatic detection of reasoning capabilities for dynamically discovered models matching `/qwen3\.7|mimo|glm-5|kimi-k3|deepseek-v4|minimax-m3/i`.
- **Reasoning Tooltip Localization**: Added localized explanatory tooltips (`models.reasoning_tooltip`) across English, Russian, and Chinese in the Settings UI.

### Fixed
- **Settings UI Reasoning Badge**: Fixed reasoning badge check in `models-section.js` to correctly detect object dictionary configurations instead of relying solely on array length.
- **Context Window Capacity Clarification**: Updated catalog documentation and descriptions to clarify that the uniform 200k tokens context parameter reflects the official ClinePass upstream completion proxy gateway limit.

## [0.3.17] - 2026-09-21

### Fixed
- **Cache Resilience (#50)**: Fixed permanent `isRevalidating` flag lock in `usageCache` and `probeCache` upon background SWR revalidation failures. The flag is now guaranteed to reset in `finally` and `catch` blocks.
- **Immediate Abort Handling (#52)**: Eliminated artificial 250ms delay and futile retry upon `AbortError` or `signal.aborted` in `fetchUsageLimits`.
- **Lifecycle Timer Cleanup (#53)**: Wrapped `autoDiscover` timer in `ctx.effect` with cleanup handler to avoid orphaned background callbacks upon plugin context unload.
- **UI Version Hardcode Removal (#56)**: Replaced hardcoded legacy `'0.3.12'` string in initial React state with dynamic retrieval from `/update` endpoint and conditional badge rendering.

### Performance
- **Single Account Pool Resolution (#51)**: Eliminated duplicate sequential IPC queries to DSH Credentials by passing the pre-resolved account pool into `resolveActiveAccountKey` within `buildStatus`.
- **Bounded Cache with Auto-Eviction (#57)**: Enforced `MAX_CACHE_ENTRIES = 50` and automatic eviction of expired entries in `usageCache` and `probeCache` to prevent long-term memory leaks.

### Refactored
- **Active Route Guard (#54)**: Converted `assertTrustedSettingsRequest` into an active route guard writing `403 Forbidden` and applied it across all write endpoints in `lib/routes/`.
- **Dead Export Wiring (#55)**: Wired `getDefaultModelIds` helper in `lib/config.js` to compute `allDefaultIds`, clearing preflight dead-export warnings.

## [0.3.16] - 2026-09-20

### Fixed
- **Strict Active Subscription Plan Model Filtering (#48)**: Correctly parsed `plan.features.included` array from `GET /users/me/plan` to discover exactly the 11 active ClinePass subscription models. Removed non-subscription models from the default `CLINE_MODELS` list (eliminating out-of-plan failures and preventing 400+ models from cluttering the DSH picker).
- **Array Parsing in `parsePlanIncludedModels`**: Added support for both string and array inputs (extracting feature entries matching `/includes\s+/i`).

## [0.3.15] - 2026-09-19

### Fixed
- **The settings form now appears on the plugin's own page.** The seat the Plugins
  page really renders as a plugin page with its configuration is a card in the
  plugin list (`plugins.item`) — the page draws the card's one-liner for
  `view: 'summary'` and the entry itself as the body of that page for
  `view: 'page'`. That is how `@goodandready-private/dsh-agentrouter` and
  `@goodandready/dsh-agent-orchestrator` have always shown their settings, while the
  `plugins.row.config` seat alone left the row without a configure control. The card
  is registered with `id: 'dsh-clinebot'`, order 60 and a static label; the row seat
  and the legacy `settings.plugin.item` card stay as fallbacks.

## [0.3.14] - 2026-09-19

### Fixed
- **The row-seat key is registered under both spellings.** The core keys a row's
  configuration page as `` `${bundle.name}#${rowId}` `` (`rowConfigKey` in
  `dsh-client-ui-plugin-manager`), and `bundle.name` may be either the package name
  (`@goodandready/dsh-clinebot`) or the short bundle name (`dsh-clinebot`) depending
  on how the manager builds its package view. Both keys are now registered for
  `plugins.row.config`, so the row's configure control appears whichever spelling the
  core compares against; the unused entry is inert.

## [0.3.13] - 2026-09-19

### Fixed
- **Settings reachable again**: the card registered into `settings.plugin.item`, a
  slot the current DSH core (0.1.6-alpha.2) no longer renders, so the plugin's
  settings were unreachable. The surface now registers into the Plugins page row
  seat `plugins.row.config` first, keyed
  `@goodandready/dsh-clinebot#dsh-clinebot` (`rowConfigKey(package, rowId)`): the
  plugin's row gains a configure control whose page is the settings form
  (`view: 'page'`, open and without our card chrome — the host page draws the title,
  icon, crumb and padding) plus a one-line state for `view: 'summary'`. The legacy
  seat stays registered as a fallback for older cores.
- The client module test now expects both seats in order.
- The change lives in `src/client/*`; `lib/client.js` is rebuilt by
  `npm run build:client` (also run by `npm test`).

## [0.3.12] - 2026-09-16

### Changed
- **Full Source Code Decomposition (< 600 Lines Limit)** (Gitea Issues #41, #29):
  - Split server-side `lib/index.js` (formerly 976 lines) into focused domain modules: `lib/access.js` (CSRF / origin security), `lib/config.js` (Schemastery configuration), `lib/provider-sync.js` (PiAi provider lifecycle & model discovery), `lib/slash-command.js` (`/cline` chat command), and `lib/routes/*` (`settings.js`, `accounts.js`, `models.js`, `auth.js`). Main entry point `lib/index.js` reduced to 148 lines.
  - Extracted `lib/account-pool.js` from `lib/cline-client.js`, reducing it from 684 to 557 lines.
  - Modularized client codebase into 16 clean source files in `src/client/` (< 480 lines each), separating locales, theme styles, error boundaries, and dedicated UI components.
  - Added zero-dependency `scripts/build-client.js` maintaining single-bundle DSH Store contract (< 256 KiB limit, actual size 57.7 KiB).
- **Test Suite Expansion**: Added `test/decomposition.test.js` validating line limits and exported domain interfaces (45 passing tests).

## [0.3.11] - 2026-09-16

### Added
- **One-Click In-App Update UI & Live Status Banner** (Gitea Issue #39): Rendered interactive update status bar in `PluginCard` / `SettingsPage`. Displays current installed version, live npm registry check indicator, and up-to-date status badge. Automatically reveals warning badge and 'Update Now' button (`update.btn`) when a newer version is released, triggering safe POST `/dsh-clinebot/update` with `x-dsh-plugin-update: 1` header and completion guidance.
- **Client Test Coverage Expansion**: Added component render assertions for one-click update UI elements and updated test state table to 41 passing unit tests.

## [0.3.10] - 2026-09-16

### Changed
- **UI Color Contrast & Adaptive Theme Compliance** (Gitea Issue #27): Replaced all hardcoded `rgba(...)` background tints and borders with CSS `color-mix(in srgb, var(--dsw-alias-state-...) X%, transparent)` for full legibility across Light and Dark DSH themes.
- **Kernel Chevron Icon Probe & Fallback** (Gitea Issue #28): Added dynamic safe probe for kernel `IconChevronDownOutline14` from `@deepseek-ai/dsh-client-ui-primitives` with pixel-perfect FallbackChevron and `.cb-chevron` / `.cb-chevron-open` rotation classes.
- **Single-Bundle Runtime Contract Documentation** (Gitea Issue #29): Formalized client single-bundle architecture and decoupled backend design in `docs/design/DESIGN.md`.
- **Packaging Sanitization & Denylist Enforcement** (Gitea Issues #25, #26, #30): Purged internal workflow files (`AGENTS.md`, `index.md`, `deploy.sh`, `release-notes.md`) from git tracking and added them to `.gitignore`. Removed redundant duplicate READMEs in `docs/` and outdated root `.tgz` artifacts, reducing unpacked package size to 200 KiB.
- **Client Module Injection Contract Clarification** (Gitea Issue #32): Documented that `dsh.client.inject: []` in `package.json` is architectural canon for plugins consuming core services (`slots`, `locale`, `settingsScope`) via `exports.inject` rather than require-table imports.
- **Immediate Quota & Probe Invalidation on Account Switch** (Gitea Issue #31): Connected `clearUsageCache()` and `clearProbeCache()` to account switching routes (`/accounts/active`, `/cline switch`) and `rotateToNextAccount()`, preventing quota telemetry from lagging or sticking to former accounts.
- **Model Validation in Slash Command** (Gitea Issue #31): Integrated `isSupportedModel()` in `/cline test [model]` to validate target models upfront before issuing upstream requests.


### Fixed
- **LLM Provider Schema Alignment (`reasoningEfforts`)** (GitHub Issue #1, Gitea Issue #35): Fixed Cordis loader validation failure (`$.providers.clinebot.models[0].reasoningEfforts expected false | { [key]: string } but got ["low","medium","high"]`). Properly map array reasoning efforts into a validated object record `{ [effort]: effort }` or `false`, resolving startup provider crash.
- **Client Localization Fallback Crash** (Gitea Issue #34): Fixed `ReferenceError: ru is not defined` in `lib/client.js` fallback registration path when `ctx.effect` is absent. Removed direct reference to deleted `ru` dictionary.
- **Settings Persistence Error Visibility** (Gitea Issue #33): Replaced empty/silent `catch {}` blocks around settings persistence in `lib/client.js` and `lib/cline-client.js` with structured warning logs (`ctx.logger.warn`) and user-facing error banners (`setErr`).
- **Semantic Version Prerelease Comparison in Host Updater** (Gitea Issue #23): Enhanced `isNewerVersion()` in `lib/updater.js` to strictly follow SemVer 2.0.0 rules for pre-release tags, ensuring pre-releases and release candidates update seamlessly.
- **Hardened Write-Route Security Validation** (Gitea Issue #22): Strengthened `isTrustedSettingsRequest()` in `lib/http.js` to rigorously validate `Origin`, `Host`, `X-Forwarded-Host`, `Referer`, and loopback remote addresses against CSRF, while maintaining full support for reverse proxies and local LAN environments.

## [0.3.9] - 2026-09-15

### Added
- **Stale-While-Revalidate (SWR) Quota Caching**: Integrated SWR caching into `fetchUsageLimits` with a 20-second TTL. Instantaneous (<2ms) responses on `/dsh-clinebot/status` and `/dsh-clinebot/usage` with background revalidation.
- **Smart Quota-Aware Failover**: Account rotation automatically skips exhausted accounts (>=95% 5h usage) and selects the account with the lowest `percentUsed`. Supports auto-recovery once `resetsAt` timestamp is reached.
- **One-Click In-App Updater (`/dsh-clinebot/update`)**: Added canonical DSH updater endpoint (`lib/updater.js`) validating loopback origin, same-origin, and `x-dsh-plugin-update` header for safe in-app upgrades.
- **Complete Chinese Localization (`zh`)**: Added comprehensive native Chinese dictionary (67+ translation keys) to `lib/client.js`.
- **DSH Canon Compliance**: Cleanly separated external Russian translation (supplied via `dsh-russian-lang`), and normalized all slash command outputs to canonical English.

### Fixed
- **Code Deduplication**: Eliminated duplicate credential and account pool helper functions between `lib/index.js` and `lib/cline-client.js`.
- **Network Keep-Alive & Cloudflare Handling**: Enforced persistent keep-alive connections on outbound requests and improved error extraction on HTML challenge responses.

## [0.3.8] - 2026-09-12

### Added
- **Stale-While-Revalidate (SWR) Network Probe** (Issue #18): Introduced in-memory SWR caching (`probeCache`) with 25s TTL for host health probes (`probeHealth`), reducing settings card status endpoint latency from ~500ms to <1ms on repeated calls while revalidating asynchronously in the background.
- **HTTP Keep-Alive Connection Reuse**: Added persistent `keepalive: true` connection options across all HTTP calls (`probeHealth`, `smokeChat`, `fetchUsageLimits`) to eliminate recurrent TCP/TLS handshakes to `api.cline.bot`.
- **Auto-Failover Account Rotation**: Implemented `rotateToNextAccount` to automatically rotate active accounts in the configured pool when encountering HTTP 429 rate limits or 100% quota exhaustion, instantly synchronizing DSH `llm-pi-ai` credentials without restarting.
- **Accurate Token Telemetry**: Extracted real usage metrics (`prompt_tokens`, `completion_tokens`, `total_tokens`) from chat completion responses, replacing static estimation counters.
- **Expanded Slash-Commands**: Extended `/cline` chat command with `/cline test [model]` (live smoke verification), `/cline ping` (real-time host connectivity test), and `/cline rotate` (manual failover).
- **Curated Models Catalog Expansion**: Added Claude 3.7 Sonnet (Hybrid Reasoning), GPT-4.5 Preview, o3-mini, Gemini 2.5 Pro / Flash, and Qwen 2.5 Coder 32B to the official `CLINE_MODELS` catalogue.
- **Debounced Model Picker Toggles**: Added 280ms debounce for model exclusion persistence in `lib/client.js`, providing 0ms UI checkbox responsiveness and preventing network request thrashing.

## [0.3.7] - 2026-09-10

### Fixed
- **Canonical Settings Namespace Registration** (Issue #16): Moved settings declaration in `lib/index.js` to `ctx.inject(['settings'], (sctx) => { sctx.settings.register(NS, Config, { base: config }) })`, guaranteeing synchronous/asynchronous namespace availability and reactive config watching via `live()`.
- **Top-Level Section Removal**: Removed the unauthorized fallback to `settings.section` in `lib/client.js`, strictly confining the plugin UI to the standard `settings.plugin.item` slot under Settings → Plugins → Plugin Settings.
- **Safe Service Resolution**: Replaced direct property access `ctx.credentials` with safe proxy lookup `(ctx?.get && ctx.get('credentials')) || ctx?.credentials`.
- **Client Mirror Invalidation & Scope Sync**: Added `refreshMirrorUntilVisible(ctx)` in `lib/client.js` to trigger settings mirror re-reads until the namespace is visible in the web client, and synchronized multi-account changes directly through `scope.set('activeAccount', accountEnv)`.
- **Duplicate-Safe Locales**: Wrapped client dictionary registration with duplicate-safe guards (`ctx.locale.register()`) preventing registration collision errors.

## [0.3.6] - 2026-09-09

### Fixed
- **Restored `handleSmoke` diagnostics handler**: Re-introduced missing `handleSmoke` click callback in `SettingsPage`, fixing `handleSmoke is not defined` runtime error during Diagnostics card interaction.
- **Defensive ErrorBoundary child rendering**: Hardened `ErrorBoundary.render()` with `this.props?.children || null` to prevent unhandled exceptions if props are omitted.
- **Comprehensive UI render integrity test**: Added recursive VDOM component tree evaluation test in `test/client-modules.test.js` covering all 190+ elements and verifying definition of all 18 event handlers.

## [0.3.5] - 2026-09-09

### Fixed
- **Settings Card React Crash & ErrorBoundary Isolation**: Wrapped `PluginCard` and `SettingsPage` with a defensive `ErrorBoundary` preventing unhandled render exceptions from unmounting the card.
- **useSyncExternalStore Stability**: Eliminated object allocations inside `getSnapshot` callback when `settingsScope` is detached or resolving, resolving infinite render loops (`Maximum update depth exceeded`).
- **Resilient Context & Reset Time Formatting**: Guaranteed fallback to module `ctx` inside `PluginCard` and added safe parsing for high-precision ISO timestamps in rolling quota progress bars.

## [0.3.4] - 2026-09-08

### Fixed
- **Cache Path Resolution**: Corrected POSIX home directory expansion (`~/`) in `resolvePathWithHome` so `~/.dsh/clinebot-models-cache.json` resolves under the user home directory instead of a root-level path.

## [0.3.3] - 2026-09-08

### Added
- **Multi-Account Pool & Fast Rotation** (Issue #8): Added full account pool support (`accounts: [{ label, apiKeyEnv }]`, `activeAccount`). Users can configure multiple ClinePass keys across personal and team subscriptions, view configuration statuses in the dedicated settings card, and pin/switch active accounts instantly without restarting DSH.
- **Web Search Integration Alignment** (Issue #9): Investigated Cline API search capabilities; confirmed search operations are natively executed via model tool-calling without requiring separate search-engine tokens or intermediate providers.
- **Fast 1-Click Browser Login Flow** (Issue #10): Added interactive browser authorization (`POST /dsh-clinebot/auth/begin` and status polling), streamlining onboarding and credential entry directly from the web settings interface.
- **Native Reasoning Effort Controls** (Issue #11): Configured `reasoningEfforts: ['low', 'medium', 'high', 'max']` on supported thinking models (`deepseek-v4-flash`, `deepseek-v4-pro`, `kimi-k3`, `minimax-m3`). Exposes native thinking controls in DSH model picker and UI badge `🧠 Reasoning`.
- **Extended Slash-Command Subcommands** (Issue #12): Enhanced `/cline` with powerful subcommands:
  - `/cline models` — Lists all available models with context length, Vision modality, and reasoning support.
  - `/cline accounts` — Displays configured account pool, active key, and environment binding status.
  - `/cline switch <label>` — Dynamically switches the active key across the account pool directly from chat.
  - `/cline quota` (default) — Full rolling quota breakdown with warning indicators and session metrics.
- **Resilient Retry Policy & Backoff** (Issue #13): Added exponential backoff retry mechanism (`retryWithBackoff`) intercepting transient 429 rate-limiting responses, `Retry-After` headers, and 5xx upstream hiccups.
- **Informative Badges & Model Meta Tags** (Issue #14): Enriched model catalogue metadata with compact human-readable badges (`[200K · Vision · Coding · Reasoning]`), Vision detection, and category filtering.
- **Offline Cold-Start Disk Caching** (Issue #15): Added persistent JSON disk caching (`saveModelsDiskCache`, `loadModelsDiskCache`) at `~/.dsh/clinebot-models-cache.json`. Newly discovered plan models survive offline restarts and cold boots without blocking startup.

## [0.3.2] - 2026-09-08

### Added
- **Automatic Plan Models Discovery**: Dynamic subscription plan models are parsed and registered automatically upon plugin startup and key configuration without requiring manual sync clicks.
- **`disabledModels` Selection Model**: Migrated model activation state to `disabledModels`. Any newly added models in the ClinePass subscription plan are enabled automatically by default, while user exclusions are reliably preserved.
- **Instant Non-Blocking Settings Status**: Limited background health check and quota ping timeout to 2500 ms in `buildStatus()`, rendering settings immediately and avoiding UI freezes on cold start or network hiccups.
- **Full DSH English & Russian Localization**: Complete translation dictionary coverage (`en` canonical and `ru`) across headers, badges, quotas, models table, metrics, and diagnostics.
- **Dynamic New Model Badges**: Newly discovered models received directly from the user's subscription plan now feature an informative `New` badge in the model picker.

### Fixed
- **DSH Registration Automation**: Provider registration in `llm-pi-ai` is now fully declarative and synchronized automatically when API credentials or model choices change. Removed redundant manual registration requirement.

## [0.3.1] - 2026-09-07

### Fixed
- **Style Isolation Attribute**: Added `data-dsh-plugin="dsh-clinebot"` (`style.dataset.dshPlugin`) to dynamically injected CSS tag in `lib/client.js`, protecting styles from cleanup during neighbor plugin HMR and profile updates.

## [0.3.0] - 2026-09-05

### Added
- **Dynamic Subscription Models Sync**: Added integration with official ClinePass plan endpoint (`GET /api/v1/users/me/plan` -> `features.included`). Models available under the user's subscription plan are parsed dynamically, mapped with fallback IDs, and synced directly to DSH provider configuration without requiring manual updates.
- **Strict Real Provider Catalog**: Replaced manual custom model entry forms with one-click dynamic synchronization (`POST /dsh-clinebot/models/sync` and UI sync button), eliminating out-of-sync manual model entries and guaranteeing 100% provider alignment.
- **Rolling Window Quota Exhaustion Warnings**: Added real-time threshold detection and prominent UI warning banners when the 5-hour rolling limit reaches 80% (warning, amber) and 95% (exhausted, red), complete with dynamic countdowns to reset.
- **Session Metrics & Usage Tracking**: Added in-memory session telemetry displaying total requests executed, estimated prompt/completion/total tokens, last roundtrip latency, and timestamp of the last request in a dedicated UI metrics card.
- **Extended `/cline` Slash-Command**: Slash-command now outputs quota warning banners and active session metrics (total calls, tokens, last request) alongside rolling window progress bars.
- **Canonical Deployment Script**: Added `deploy.sh` script conforming to dhsplugins standard for automated profile installation and service restart (Issue #3).

### Fixed
- **Slot Registration Smell**: Fixed dual unconditional slot registration: plugin card now registers primarily in `settings.plugin.item`, with graceful fallback to `settings.section` if not declared (Issue #5).
- **Settings Snapshot Status & Reactivity**: Integrated reactive `ctx.settingsScope` binding with `useSyncExternalStore`, checking snapshot status (`ready`, `loading`, `unavailable`) and propagating edits via `scope.set()` (Issue #6).
- **Slot Locales**: Attached `locale: NS` to slot options and registered localized dictionaries with `ctx.locale.register()` (Issue #7).
- **Button Hover State**: Fixed CSS button hover visibility regression on primary action buttons.

## [0.2.1] - 2026-09-05

### Fixed
- **Client Bundle Inject Compatibility**: Resolved client-side inject bundle loading for DSH web profile runtime.

## [0.2.0] - 2026-09-04

### Added
- **Dedicated Settings Page**: Added standalone Settings section in DSH (`settings.section`, order 28, menu item **ClineBot**) alongside the compact plugin card (`settings.plugin.item`).
- **Quota & Usage Limits Dashboard**: Integrated real-time tracking of official ClinePass rolling windows (`GET /users/me/plan/usage-limits`):
  - 5-hour rolling limit progress bar with countdown to window reset.
  - Weekly limit progress bar with percentage remaining.
  - User account email and monthly renewal cycle tracking.
- **In-UI Secure Key Storage**: Added field to paste API keys directly in the web UI, safely saving into DSH credentials storage (`~/.dsh/.credentials.yaml`) via `ctx.credentials.set(credentialRef(apiKeyEnv), key)`.
- **Custom Models Manager**: Added UI form to register new ClinePass models (ID, name, context size, Vision support) directly into the catalog without waiting for plugin updates.
- **Model Picker Management**: Granular checkboxes to enable/disable models exposed to the DSH chat picker, with quick filters ("All", "Vision Only", "Coding", "Recommended").
- **Slash-Command `/cline`**: Registered chat slash-command showing subscription status, quota progress bars, ping latency, and active model.
- Extended automated unit test suite (`test/cline-client.test.js`, `test/models.test.js`) with 9 tests covering usage limits, custom models, and credential storage.

## [0.1.0] - 2026-09-04

### Added
- Initial release of `@goodandready/dsh-clinebot`.
- Curated static catalogue for 11 official ClinePass open-weights models (`lib/models.js`).
- Native OpenAI-compatible client wrapper with health probes and latency-measuring smoke chat completions (`lib/cline-client.js`).
- Cordis service module injecting `settings`, `webServer`, and `credentials` with automatic DSH `llm-pi-ai` provider registration (`lib/index.js`).