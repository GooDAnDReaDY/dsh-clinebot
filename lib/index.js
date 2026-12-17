import { Config, publicConfig, plainConfig, volatileConfig, isVolatileRef, NS } from './config.js'
import { registerPluginUpdater } from './updater.js'
import {
  sessionStats,
  recordSessionRequest,
  resetSessionStats,
  clearUsageCache,
  clearProbeCache,
  clearCatalogFeedCache,
} from './cline-client.js'
import { rotateToNextAccount } from './account-pool.js'
import { PROVIDER_ID } from './models.js'
import {
  autoDiscoverPlanModels,
  resolveActiveAccountKey,
} from './provider-sync.js'
import { attachmentStore } from './adapter-helpers.js'
import { registerSettingsRoutes } from './routes/settings.js'
import { registerAccountsRoutes } from './routes/accounts.js'
import { registerModelsRoutes } from './routes/models.js'
import { registerAuthRoutes } from './routes/auth.js'
import { ClineBotAdapter } from './adapter.js'
import { registerSlashCommand } from './slash-command.js'
import { ClineBotSearchProvider, CLINEBOT_SEARCH_PROVIDER_ID } from './web-search.js'
import { resolveAccountPool } from './account-pool.js'
import { loadStats, flushStats, resolvePath, switchStatsStorage, setStatsRetentionDays, setStatsLogger } from './stats-storage.js'
import { loadPublicPriceCache } from './price-sync.js'
import { setPublicPriceCatalog } from './model-prices.js'
import { loadAccountEvents, flushAccountEvents, recordAccountEvent } from './account-events.js'
import { setAccountEventSink, resetSessionRouter } from './session-router.js'
import { service, migrateLegacyPiAiProvider } from './services.js'
import { applyTuiSettings } from './tui-settings.js'
import { isSafeDataPath, defaultStatsPath, defaultEventLogPath, defaultPriceCatalogPath, defaultModelsCachePath } from './path-safety.js'
import { safeDict, setOwn } from './safe-dict.js'

export const name = '@goodandready/dsh-clinebot'
export const inject = []

const CATALOG_REFRESH_MS = 6 * 60 * 60 * 1000
const CATALOG_STALE_MS = 5 * 60 * 1000

export function configReader(config) {
  return () => config
}

export { NS, Config, sessionStats, recordSessionRequest, resetSessionStats, rotateToNextAccount }

export function apply(ctx, config) {
  let currentConfig = config || {}
  const overrides = safeDict()
  const getConfig = () => {
    if (!currentConfig) return currentConfig
    if (Object.isFrozen(currentConfig)) {
      return new Proxy({}, {
        get(_target, prop) {
          const orig = Reflect.get(currentConfig, prop)
          if (isVolatileRef(orig) || Object.getOwnPropertyDescriptor(currentConfig, prop)?.get) {
            return orig
          }
          if (prop in overrides) {
            return overrides[prop]
          }
          return orig
        },
        has(_target, prop) {
          return prop in overrides || Reflect.has(currentConfig, prop)
        },
        ownKeys() {
          return Array.from(new Set([...Reflect.ownKeys(currentConfig), ...Object.keys(overrides)]))
        },
        getOwnPropertyDescriptor(_target, prop) {
          if (prop in overrides) {
            return { configurable: true, enumerable: true, value: overrides[prop], writable: true }
          }
          const desc = Object.getOwnPropertyDescriptor(currentConfig, prop)
          if (desc) {
            return { configurable: true, enumerable: desc.enumerable ?? true, value: Reflect.get(currentConfig, prop) }
          }
          return undefined
        }
      })
    }
    return currentConfig
  }
  const live = () => plainConfig(Config(plainConfig(getConfig() || config || {})))
  let settingsApi
  let adapterRegistration = null
  let adapterDirectory = null
  // Retry budget the registered route currently carries. DSH resolves the policy
  // at registration time, so a settings change needs an atomic route replace.
  let appliedRetryMaxRetries = null

  const syncProviderState = async (cfg) => {
    try {
      const pub = publicConfig(cfg)
      if (adapterRegistration) {
        adapterRegistration.replace(pub.enabled ? [PROVIDER_ID] : [])
      }
    } catch {
      /* ignore transient settings unavailable */
    }
  }

  /**
   * Re-register the provider route when the retry budget changed.
   *
   * DSH captures `providerRetryPolicy()` once per registration, so saving a new
   * `retryMaxRetries` in Settings would otherwise keep the old budget until the
   * plugin was restarted. `replace()` swaps the routes of the same registration
   * atomically — an empty set still tracks `enabled` — and only a real change
   * triggers it, because a replace republishes `llm/adapters-updated`.
   */
  const syncRetryPolicy = (cfg) => {
    try {
      if (!adapterRegistration) return
      const pub = publicConfig(cfg)
      if (pub.retryMaxRetries === appliedRetryMaxRetries) return
      appliedRetryMaxRetries = pub.retryMaxRetries
      adapterRegistration.replace(pub.enabled ? [PROVIDER_ID] : [])
    } catch {
      /* ignore transient settings unavailable */
    }
  }

  let autoDiscoverInFlight = false
  const triggerAutoDiscover = () => {
    if (autoDiscoverInFlight) return
    autoDiscoverInFlight = true
    Promise.resolve(autoDiscoverPlanModels(ctx, {
      live,
      getSettingsApi: () => settingsApi,
      syncProviderState,
    }))
      .catch((err) => {
        ctx?.logger?.warn?.(`[dsh-clinebot] Auto-discover background task failed: ${err?.message || err}`)
      })
      .finally(() => {
        autoDiscoverInFlight = false
      })
  }

  const initial = publicConfig(live())
  let activeStatsPath = resolvePath(isSafeDataPath(initial.statsPath) ? initial.statsPath : defaultStatsPath())
  setStatsRetentionDays(initial.statsRetentionDays)
  setPublicPriceCatalog(loadPublicPriceCache(isSafeDataPath(initial.priceCatalogPath) ? initial.priceCatalogPath : defaultPriceCatalogPath()))
  let activeEventPath = resolvePath(isSafeDataPath(initial.eventLogPath) ? initial.eventLogPath : defaultEventLogPath())
  loadAccountEvents(activeEventPath)
  setAccountEventSink(recordAccountEvent)
  setStatsLogger(ctx?.logger)
  loadStats(activeStatsPath)

  const syncStatsStorage = (cfg) => {
    const pub = publicConfig(cfg)
    setStatsRetentionDays(pub.statsRetentionDays)
    const priceCatalogPath = isSafeDataPath(pub.priceCatalogPath) ? pub.priceCatalogPath : defaultPriceCatalogPath()
    setPublicPriceCatalog(loadPublicPriceCache(priceCatalogPath))
    const nextEventPath = resolvePath(isSafeDataPath(pub.eventLogPath) ? pub.eventLogPath : defaultEventLogPath())
    if (nextEventPath !== activeEventPath) {
      flushAccountEvents()
      activeEventPath = nextEventPath
      loadAccountEvents(activeEventPath)
    }
    const nextPath = resolvePath(isSafeDataPath(pub.statsPath) ? pub.statsPath : defaultStatsPath())
    if (nextPath !== activeStatsPath) {
      switchStatsStorage(nextPath)
      activeStatsPath = nextPath
    }
  }

  const normalizeEndpoint = (url) => String(url || '').trim().replace(/\/+$/, '')
  const getCatalogIdentity = (cfg) => {
    const pub = publicConfig(cfg)
    return `${normalizeEndpoint(pub.baseUrl)}::${String(pub.activeAccount || '').trim()}::${String(pub.apiKeyEnv || '').trim()}`
  }

  let lastCatalogIdentity = getCatalogIdentity(live())
  const resetCatalogSnapshot = () => {
    try {
      if (currentConfig && typeof currentConfig === 'object') {
        currentConfig.dynamicModels = []
        currentConfig.planSyncedAt = 0
      }
    } catch {
      /* ignore read-only or frozen */
    }
    overrides.dynamicModels = []
    overrides.planSyncedAt = 0
    clearUsageCache()
    clearProbeCache()
    clearCatalogFeedCache()
  }

  if (typeof ctx?.on === 'function') {
    ctx.on('loader/volatile-update', () => {
      const liveCfg = live()
      const currentIdentity = getCatalogIdentity(liveCfg)
      if (currentIdentity !== lastCatalogIdentity) {
        lastCatalogIdentity = currentIdentity
        resetCatalogSnapshot()
      }
      syncStatsStorage(liveCfg)
      syncRetryPolicy(liveCfg)
    })
  }

  const getRevision = (svc) => {
    try {
      return svc?.describe?.().find((row) => row.ns === NS)?.revision
    } catch {
      return undefined
    }
  }

  const applyConfigMutations = (target, source) => {
    const targetConfig = typeof target === 'function' ? target() : target
    if (targetConfig && typeof targetConfig === 'object') {
      if (Object.isFrozen(targetConfig)) {
        for (const [key, value] of Object.entries(source)) {
          const orig = targetConfig[key]
          if (isVolatileRef(orig) || Object.getOwnPropertyDescriptor(targetConfig, key)?.get) {
            continue
          }
          setOwn(overrides, key, plainConfig(value))
        }
        return
      }
      for (const [key, value] of Object.entries(source)) {
        try {
          if (isVolatileRef(targetConfig[key])) {
            // Cosmokit native Volatile references are reactive and authoritative;
            // preserve the reference without overwriting with plain value.
            continue
          }
          const desc = Object.getOwnPropertyDescriptor(targetConfig, key)
          if (desc?.get && !desc.set) {
            continue
          }
          // `source` is a Config instance whose volatile fields may still be
          // boxes; store the plain value for non-reactive target fields.
          const plainValue = plainConfig(value)
          if (desc?.set) {
            targetConfig[key] = plainValue
          } else {
            setOwn(targetConfig, key, plainValue)
          }
        } catch {
          /* ignore read-only */
        }
      }
    }
  }

/** Serialize settings writes so two mutations cannot read the same rev (#339). */
function withSettingsWriteLock(api) {
  let tail = Promise.resolve()
  const queue = (fn) => {
    const run = tail.then(fn, fn)
    tail = run.then(() => undefined, () => undefined)
    return run
  }
  const locked = {};
  for (const [name, value] of Object.entries(api)) locked[name] = value
  for (const name of ['replace', 'update', 'mutate']) {
    if (typeof api[name] === 'function') locked[name] = (next) => queue(() => api[name](next))
  }
  return locked
}

  const replaceImpl = async (next) => {
    const svc = ctx?.get?.('settings')
    if (!svc || (typeof svc.replace !== 'function' && typeof svc.update !== 'function')) {
      throw new Error('DSH settings service is unavailable or non-writable')
    }
    const prevIdentity = getCatalogIdentity(live())
    const parsed = Config(structuredClone(plainConfig(next)))
    const nextIdentity = getCatalogIdentity(parsed)
    const identityChanged = nextIdentity !== prevIdentity
    if (identityChanged) {
      if (!('dynamicModels' in next)) parsed.dynamicModels = []
      if (!('planSyncedAt' in next)) parsed.planSyncedAt = 0
    }
    const payload = volatileConfig(parsed)
    const rev = getRevision(svc)
    if (typeof svc.replace === 'function') {
      await svc.replace(NS, payload, rev)
    } else {
      await svc.update(NS, payload, rev)
    }
    if (identityChanged) {
      lastCatalogIdentity = nextIdentity
      resetCatalogSnapshot()
    }
    applyConfigMutations(currentConfig, parsed)
    syncStatsStorage(live())
    await syncProviderState(live())
    return plainConfig(parsed)
  }

  const updateImpl = async (patch) => {
    const svc = ctx?.get?.('settings')
    if (!svc || (typeof svc.update !== 'function' && typeof svc.replace !== 'function')) {
      throw new Error('DSH settings service is unavailable or non-writable')
    }
    const plainPatch = plainConfig(patch) || {}
    const prevIdentity = getCatalogIdentity(live())
    // Merge into the stored snapshot, never the derived `publicConfig()` view:
    // that view injects a synthetic `*` context override and a fallback
    // defaultModel that would otherwise be persisted and freeze user settings.
    const merged = Config({ ...plainConfig(live()), ...plainPatch })
    const nextIdentity = getCatalogIdentity(merged)
    const identityChanged = nextIdentity !== prevIdentity
    if (identityChanged) {
      if (!('dynamicModels' in plainPatch)) merged.dynamicModels = []
      if (!('planSyncedAt' in plainPatch)) merged.planSyncedAt = 0
    }
    const payload = volatileConfig(merged)
    const rev = getRevision(svc)
    if (typeof svc.replace === 'function') {
      await svc.replace(NS, payload, rev)
    } else {
      await svc.update(NS, payload, rev)
    }
    if (identityChanged) {
      lastCatalogIdentity = nextIdentity
      resetCatalogSnapshot()
    }
    applyConfigMutations(currentConfig, merged)
    syncStatsStorage(live())
    await syncProviderState(live())
    return plainConfig(merged)
  }

  /**
   * Serialized read-modify-write: `mutator` receives the stored config inside
   * the write lock and returns a patch. This prevents two routes that each
   * snapshot `live()` before persisting from overwriting each other.
   */
  const mutateImpl = async (mutator) => {
    const current = plainConfig(live())
    const patch = await mutator(current)
    if (patch === undefined || patch === null) return current
    return updateImpl(patch)
  }

  settingsApi = withSettingsWriteLock({
    get: () => live(),
    replace: replaceImpl,
    update: updateImpl,
    mutate: mutateImpl,
  })

  if (typeof ctx.effect === 'function') {
    ctx.effect(() => {
      return () => {
        const safeStatsPath = isSafeDataPath(activeStatsPath) ? resolvePath(activeStatsPath) : defaultStatsPath()
        flushStats(safeStatsPath)
        flushAccountEvents()
        setAccountEventSink(null)
        resetSessionRouter()
      }
    }, 'dsh-clinebot: stats-storage')
  }

  const routeEnv = {
    live,
    getSettingsApi: () => settingsApi,
    syncProviderState,
    triggerAutoDiscover,
  }

  const ensureAdapter = () => {
    if (typeof ctx.inject !== 'function') return
    ctx.inject(['llm'], (llmCtx) => {
      const llm = llmCtx?.llm || llmCtx?.get?.('llm')
      if (!llm || typeof llm.registerAdapter !== 'function') return
      try {
        const adapter = new ClineBotAdapter({
          ctx,
          live,
          resolveAttachments: () => attachmentStore(ctx),
          logger: ctx?.logger,
        })
        adapterRegistration = llm.registerAdapter([PROVIDER_ID], adapter)
        appliedRetryMaxRetries = publicConfig(live()).retryMaxRetries
        if (typeof llm.registerConfigurableProviders === 'function') {
          adapterDirectory = llm.registerConfigurableProviders([{
            provider: PROVIDER_ID,
            displayName: 'ClineBot (ClinePass)',
            settingsNs: NS,
            settingsPath: [],
            defaultBaseURL: 'https://api.cline.bot/api/v1',
          }])
        }
        ctx.effect(() => () => {
          try { adapterDirectory?.() } catch { /* explicit best-effort fallback: non-fatal by design */ }
          try { adapterRegistration?.() } catch { /* explicit best-effort fallback: non-fatal by design */ }
          adapterDirectory = null
          adapterRegistration = null
        }, 'dsh-clinebot: llm adapter')
        void syncProviderState(live())
        void migrateLegacyPiAiProvider(ctx)
      } catch (error) {
        ctx?.logger?.warn?.('[dsh-clinebot] Failed to register llm adapter: ' + (error?.message || error))
      }
    })
  }
  ensureAdapter()
  applyTuiSettings(ctx, { live })

  if (typeof ctx.inject === 'function') {
    ctx.inject(['settings'], () => {
      void migrateLegacyPiAiProvider(ctx)
    })
  }

  void syncProviderState(live())
  if (typeof ctx.effect === 'function') {
    ctx.effect(() => {
      const timer = setTimeout(triggerAutoDiscover, 500)
      const retryTimer = setTimeout(triggerAutoDiscover, 3000)
      const lateRetry = setTimeout(() => {
        const syncedAt = Number(publicConfig(live()).planSyncedAt || 0)
        if (Date.now() - syncedAt >= CATALOG_STALE_MS) triggerAutoDiscover()
      }, 15000)
      const refreshTimer = setInterval(() => {
        const syncedAt = Number(publicConfig(live()).planSyncedAt || 0)
        if (Date.now() - syncedAt >= CATALOG_REFRESH_MS) triggerAutoDiscover()
      }, 60 * 60 * 1000)
      for (const handle of [timer, retryTimer, lateRetry, refreshTimer]) {
        if (typeof handle.unref === 'function') handle.unref()
      }
      return () => {
        clearTimeout(timer)
        clearTimeout(retryTimer)
        clearTimeout(lateRetry)
        clearInterval(refreshTimer)
      }
    }, 'dsh-clinebot: auto-discover')
  }

  let webSurfacesRegistered = false
  const registerWebSurfaces = (webCtx) => {
    if (webSurfacesRegistered) return
    const ws = service(webCtx, 'webServer')
    if (!ws?.register) return
    webSurfacesRegistered = true

    let hasWebServer = false
    try {
      hasWebServer = Boolean(webCtx.webServer)
    } catch {
      // Strict Cordis contexts throw on missing services; the proxy below
      // supplies `webServer` for registrations either way.
      hasWebServer = false
    }
    const safeWebCtx = hasWebServer ? webCtx : new Proxy(webCtx, {
      get(target, prop, receiver) {
        if (prop === 'webServer') return ws
        return Reflect.get(target, prop, receiver)
      },
    })

    const unregisterUpdater = registerPluginUpdater(safeWebCtx, {
      endpoint: '/dsh-clinebot/update',
      packageName: name,
      manifestUrl: new URL('../package.json', import.meta.url),
    })
    if (typeof safeWebCtx.effect === 'function') {
      safeWebCtx.effect(() => () => unregisterUpdater?.(), 'dsh-clinebot: updater')
    }

    registerSettingsRoutes(safeWebCtx, routeEnv)
    registerAccountsRoutes(safeWebCtx, routeEnv)
    registerModelsRoutes(safeWebCtx, routeEnv)
    registerAuthRoutes(safeWebCtx, routeEnv)
  }

  if (service(ctx, 'webServer')?.register) {
    registerWebSurfaces(ctx)
  }
  if (typeof ctx.inject === 'function') {
    // Headless/TUI profiles mount no web server; the adapter and slash command
    // still work, and web routes appear if a server mounts later.
    // In Cordis 4.1.0, ctx.inject creates a child context with 'webServer' in inject.
    ctx.inject(['webServer'], registerWebSurfaces)
  }

  registerSlashCommand(ctx, {
    live,
    getSettingsApi: () => settingsApi,
    syncProviderState,
  })

  // Native DSH WebSearchProvider over ctx.web (#233)
  if (typeof ctx.inject === 'function') {
    ctx.inject(['web'], (webCtx) => {
      const cfg = publicConfig(live())
      if (cfg.webSearch === false) return
      const web = webCtx?.get?.('web')
      if (web && typeof web.registerSearchProvider === 'function') {
        const searchProvider = new ClineBotSearchProvider({
          logger: ctx?.logger,
          getBaseUrl: () => publicConfig(live()).baseUrl,
          getApiKey: async () => {
            const active = await resolveActiveAccountKey(ctx, live())
            return active?.value || ''
          },
        })
        try {
          const unreg = web.registerSearchProvider(CLINEBOT_SEARCH_PROVIDER_ID, searchProvider)
          if (typeof ctx.effect === 'function') {
            ctx.effect(() => () => {
              try { if (typeof unreg === 'function') unreg() } catch { /* explicit best-effort fallback: non-fatal by design */ }
            }, 'dsh-clinebot: web search provider')
          }
        } catch (e) {
          ctx?.logger?.warn?.('[dsh-clinebot] Failed to register web search provider: ' + (e?.message || e))
        }
      }
    })
  }
}
