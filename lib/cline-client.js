import { createHash } from 'node:crypto'
import { isSecureRemoteBaseUrl } from './http.js'
import { sanitizeDiagnostic } from './transport/cline-transport.js'
export {
  resolveApiKey,
  saveCredentialKey,
  deleteCredentialKey,
  resolveKeyValue,
} from './credential-refs.js'

/**
 * ClineBot / ClinePass client helpers for DeepSeek Harness.
 *
 * Implements OpenAI-compatible chat completions interface, usage quota tracking,
 * Stale-While-Revalidate caching, smart failover, and secure credential storage.
 */

import {
  DEFAULT_MODEL_ID,
  mergePlanModelVariants,
  parsePlanIncludedModels,
} from './models.js'
import { buildSubscriptionModels } from './model-catalog.js'

export const DEFAULT_BASE_URL = 'https://api.cline.bot/api/v1'
export const DEFAULT_API_KEY_ENV = 'CLINEBOT_API_KEY'
export const DEFAULT_TIMEOUT_MS = 15000
export const DEFAULT_SMOKE_TIMEOUT_MS = 25000
export const DEFAULT_STREAM_IDLE_TIMEOUT_MS = 30000
const USAGE_CACHE_TTL_MS = 60000
// The model list and its parameter catalog change with plan and upstream
// releases, not per request, so one fetch serves a long session.
const CATALOG_FEED_TTL_MS = 30 * 60 * 1000

/** Last successful subscription feed and parameter catalog in this process. */
export const catalogFeedCache = { base: null, authKey: null, subscriptionIds: null, catalog: null, expiresAt: 0 }

export function clearCatalogFeedCache() {
  Object.assign(catalogFeedCache, { base: null, authKey: null, subscriptionIds: null, catalog: null, expiresAt: 0 })
}

export { DEFAULT_MODEL_ID }

// Credentials helpers extracted to ./credential-refs.js

/**
 * Normalize base URL ensuring clean format without trailing slashes.
 */
export function normalizeBaseUrl(raw) {
  let s = String(raw || '').trim().replace(/\/+$/, '')
  if (!s) return DEFAULT_BASE_URL
  s = s.replace(/\/chat\/completions$/i, '')
  if (s === 'https://api.cline.bot' || s === 'http://api.cline.bot') {
    s += '/api/v1'
  }
  return s
}

export {
  sessionStats,
  recordSessionRequest,
  recordSmokeTest,
  resetSessionStats,
} from './telemetry.js'



function abortAfter(ms) {
  const ac = new AbortController()
  const timer = setTimeout(() => ac.abort(), Math.max(1, Number(ms) || DEFAULT_TIMEOUT_MS))
  if (typeof timer.unref === 'function') timer.unref()
  return { signal: ac.signal, cancel: () => clearTimeout(timer) }
}

// In-memory caches for quota queries and host health probes
export const MAX_CACHE_ENTRIES = 50
export const usageCache = new Map()
export const probeCache = new Map()

export function setBoundedCache(map, key, value, maxEntries = MAX_CACHE_ENTRIES) {
  if (map.size >= maxEntries) {
    const now = Date.now()
    for (const [k, v] of map.entries()) {
      if (v.expiresAt && v.expiresAt < now) {
        map.delete(k)
      }
    }
    if (map.size >= maxEntries) {
      const oldestKey = map.keys().next().value
      if (oldestKey) map.delete(oldestKey)
    }
  }
  map.set(key, value)
}

export function clearProbeCache() {
  probeCache.clear()
}

/**
 * Build an opaque, collision-free cache key from normalized baseUrl and full apiKey.
 * Never leaks the raw apiKey or fingerprint into UI/logs.
 *
 * @param {string} baseUrl
 * @param {string} apiKey
 * @returns {string}
 */
export function buildUsageCacheKey(baseUrl = '', apiKey = '') {
  const normBase = normalizeBaseUrl(baseUrl)
  const normKey = String(apiKey || '').trim()
  if (!normKey) return ''
  const hash = createHash('sha256')
    .update(`${normBase}\0${normKey}`)
    .digest('hex')
    .slice(0, 32)
  return `cline:usage:${hash}`
}

export function clearUsageCache(baseUrl, apiKey) {
  if (baseUrl && apiKey) {
    const key = buildUsageCacheKey(baseUrl, apiKey)
    usageCache.delete(key)
  } else {
    usageCache.clear()
  }
}

/**
 * Resilient retry runner for transient network errors (ECONNRESET, ETIMEDOUT, 502, 503, 504, 429).
 */
export async function retryWithBackoff(fn, {
  maxRetries = 3,
  initialDelayMs = 500,
  maxDelayMs = 5000,
} = {}) {
  let attempt = 0
  let delay = initialDelayMs
  while (true) {
    try {
      const res = await fn()
      if (res && typeof res.status === 'number' && [429, 502, 503, 504].includes(res.status) && attempt < maxRetries) {
        attempt++
        if (res.body) {
          try {
            if (typeof res.body.cancel === 'function') {
              res.body.cancel().catch(() => { void 0 })
            } else if (typeof res.body.destroy === 'function') {
              res.body.destroy()
            }
          } catch {
            /* ignore cancel error */
          }
        }
        const retryAfter = res.headers?.get ? Number(res.headers.get('retry-after')) * 1000 : 0
        const waitTime = retryAfter > 0 ? Math.min(retryAfter, maxDelayMs) : delay
        await new Promise((r) => setTimeout(r, waitTime))
        delay = Math.min(delay * 2, maxDelayMs)
        continue
      }
      return res
    } catch (err) {
      if (attempt < maxRetries) {
        attempt++
        await new Promise((r) => setTimeout(r, delay))
        delay = Math.min(delay * 2, maxDelayMs)
        continue
      }
      throw err
    }
  }
}

/**
 * Fetch the subscription model list and the parameter catalog behind it.
 *
 * `GET /ai/cline/recommended-models` names the models the active plan serves;
 * `GET /ai/cline/models` describes those upstream models (context length,
 * maximum completion tokens, input modalities, supported parameters). Neither
 * endpoint is documented, and both answer without credentials, but the key is
 * still sent so a future per-plan filter keeps working. Failures return `null`
 * for the affected part instead of throwing, so the caller can fall back to the
 * plan feature sentence and the static capacity table.
 *
 * @param {string} base - normalized API base URL.
 * @param {Record<string, string>} headers - request headers including authorization.
 * @param {AbortSignal} signal - request lifetime.
 * @param {typeof fetch} fetchImpl - fetch implementation.
 * @returns {Promise<{ subscriptionIds: string[] | null, catalog: Array<Record<string, unknown>> | null }>}
 */
export async function fetchSubscriptionCatalog(base, headers, signal, fetchImpl = fetch) {
  const authValue = String(headers?.Authorization || headers?.authorization || '')
  const authKey = createHash('sha256').update(authValue).digest('hex').slice(0, 16)
  const sameKey = catalogFeedCache.base === base && catalogFeedCache.authKey === authKey
  if (sameKey && catalogFeedCache.expiresAt > Date.now()) {
    return { subscriptionIds: catalogFeedCache.subscriptionIds, catalog: catalogFeedCache.catalog }
  }
  const request = (path) => fetchImpl(`${base}${path}`, {
    method: 'GET',
    headers,
    signal,
    keepalive: true,
  }).catch(() => null)
  const [feedRes, catalogRes] = await Promise.all([
    request('/ai/cline/recommended-models'),
    request('/ai/cline/models'),
  ])

  let subscriptionIds = null
  if (feedRes?.ok) {
    const feed = await feedRes.json().catch(() => null)
    const collection = feed?.clinePass ?? feed?.cline_pass ?? null
    if (Array.isArray(collection)) {
      subscriptionIds = collection
        .map((entry) => (typeof entry === 'string' ? entry : entry?.id))
        .filter((id) => typeof id === 'string' && id.length > 0)
    } else if (collection && typeof collection === 'object') {
      subscriptionIds = Object.keys(collection)
    }
  }

  let catalog = null
  if (catalogRes?.ok) {
    const body = await catalogRes.json().catch(() => null)
    catalog = Array.isArray(body?.data) ? body.data : null
  }

  // Cache the parts independently for the same account: a catalog outage must
  // not hide a fresh list, but a different account must never reuse old ids.
  catalogFeedCache.base = base
  catalogFeedCache.authKey = authKey
  catalogFeedCache.subscriptionIds = subscriptionIds ?? (sameKey ? catalogFeedCache.subscriptionIds : null)
  catalogFeedCache.catalog = catalog ?? (sameKey ? catalogFeedCache.catalog : null)
  if (subscriptionIds !== null || catalog !== null) {
    catalogFeedCache.expiresAt = Date.now() + CATALOG_FEED_TTL_MS
  }
  return { subscriptionIds, catalog }
}

/**
 * Fetch official ClinePass rate limits and account quota.
 * Uses Stale-While-Revalidate (SWR) caching with keep-alive and network retry.
 */
export async function fetchUsageLimits(baseUrl, apiKey, {
  timeoutMs = DEFAULT_TIMEOUT_MS,
  fetchImpl = fetch,
  bypassCache = false,
  includeCatalog = false,
  ttlMs = USAGE_CACHE_TTL_MS,
} = {}) {
  const base = normalizeBaseUrl(baseUrl)
  if (!apiKey) {
    return { ok: false, error: 'API key is missing' }
  }
  if (!isSecureRemoteBaseUrl(base)) {
    return { ok: false, error: 'Insecure protocol: remote usage requests require https:' }
  }

  const cacheKey = buildUsageCacheKey(base, apiKey)
  const now = Date.now()

  const doFetch = async () => {
    const { signal, cancel } = abortAfter(timeoutMs)
    try {
      const headers = {
        Authorization: `Bearer ${apiKey}`,
        Accept: 'application/json',
      }

      let limitsRes
      try {
        limitsRes = await fetchImpl(`${base}/users/me/plan/usage-limits`, {
          method: 'GET',
          headers,
          signal,
          keepalive: true,
        })
      } catch (netErr) {
        if (signal?.aborted || netErr?.name === 'AbortError') throw netErr
        // Quick 1-retry fallback on transient network drop
        await new Promise((r) => setTimeout(r, 250))
        if (signal?.aborted || netErr?.name === 'AbortError') throw netErr
        limitsRes = await fetchImpl(`${base}/users/me/plan/usage-limits`, {
          method: 'GET',
          headers,
          signal,
          keepalive: true,
        })
      }

      if (!limitsRes.ok) {
        const errText = await limitsRes.text().catch(() => '')
        const outcome = {
          ok: false,
          status: limitsRes.status,
          error: `ClinePass limits error (HTTP ${limitsRes.status}): ${sanitizeDiagnostic(errText)}`,
          checkedAt: Date.now(),
        }
        if (!usageCache.has(cacheKey)) {
          setBoundedCache(usageCache, cacheKey, { data: outcome, expiresAt: Date.now() + 5000, isRevalidating: false })
        }
        return outcome
      }

      const limitsData = await limitsRes.json().catch(() => ({}))
      const rawLimits = limitsData?.data?.limits || limitsData?.limits || []

      const normalizeLimitType = (value) => String(value || '')
        .trim()
        .toLowerCase()
        .replace(/_/g, '-')
        .replace(/\s+/g, '-')

      const parseWindow = (types) => {
        const aliases = Array.isArray(types) ? types : [types]
        const found = Array.isArray(rawLimits)
          ? rawLimits.find((limit) => aliases.includes(normalizeLimitType(limit?.type || limit?.window || limit?.name)))
          : null
        if (!found) return null
        const percentUsed = typeof found.percentUsed === 'number'
          ? Math.max(0, Math.min(100, Math.round(found.percentUsed * 10) / 10))
          : 0
        const remainingPercent = Math.max(0, Math.round((100 - percentUsed) * 10) / 10)
        return {
          type: normalizeLimitType(found.type || found.window || found.name),
          percentUsed,
          remainingPercent,
          resetsAt: found.resetsAt || null,
        }
      }

      const fiveHour = parseWindow(['5-hour', '5h', 'five-hour', 'fivehour', 'rolling', 'session'])
      const weekly = parseWindow(['weekly', 'week', '7-day', '7day'])
      const monthly = parseWindow(['monthly', 'month', '30-day', '30day'])

      let userEmail = null
      let createdAt = null
      let planDisplayName = 'ClinePass'
      let planModels = []
      let dynamicModels = []

      try {
        const catalogFeedPromise = includeCatalog
          ? fetchSubscriptionCatalog(base, headers, signal, fetchImpl)
            .catch(() => ({ subscriptionIds: null, catalog: null }))
          : Promise.resolve(null)
        const [meRes, planRes, catalogRes] = await Promise.all([
          fetchImpl(`${base}/users/me`, { method: 'GET', headers, signal, keepalive: true }).catch(() => null),
          fetchImpl(`${base}/users/me/plan`, { method: 'GET', headers, signal, keepalive: true }).catch(() => null),
          includeCatalog
            ? fetchImpl(`${base}/models`, { method: 'GET', headers, signal, keepalive: true }).catch(() => null)
            : Promise.resolve(null),
        ])

        if (meRes?.ok) {
          const meData = await meRes.json().catch(() => ({}))
          userEmail = meData?.data?.email || meData?.email || null
          createdAt = meData?.data?.createdAt || meData?.createdAt || null
        }

        if (planRes?.ok) {
          const planData = await planRes.json().catch(() => ({}))
          const plan = planData?.data?.plan || planData?.data || planData?.plan || planData
          const name = plan?.displayName || plan?.title || plan?.name || 'ClinePass'
          const priceCents = typeof plan?.pricePerSeatCents === 'number'
            ? plan.pricePerSeatCents
            : (typeof plan?.priceInCents === 'number' ? plan.priceInCents : null)
          if (priceCents !== null) {
            planDisplayName = `${name} ($${(priceCents / 100).toFixed(2)}/mo)`
          } else {
            planDisplayName = name
          }
          const featuresIncluded = plan?.features?.included || plan?.includedModels
          if (featuresIncluded) {
            planModels = parsePlanIncludedModels(featuresIncluded)
          }
        }

        if (includeCatalog) {
          const feed = await catalogFeedPromise
          const feedIds = Array.isArray(feed.subscriptionIds) ? feed.subscriptionIds : []
          // The feed is global to the product while the plan sentence is built
          // per subscription; one names a model the other omits, so keep both
          // and let the parameter catalog decide the capacity.
          const ids = [...new Set([...feedIds, ...planModels.map((model) => model.id)])]
          if (ids.length > 0) {
            dynamicModels = buildSubscriptionModels(ids, feed.catalog ?? [])
          }
        }
        if (dynamicModels.length === 0) dynamicModels = planModels

        if (includeCatalog && catalogRes?.ok) {
          const catalogData = await catalogRes.json().catch(() => ({}))
          dynamicModels = mergePlanModelVariants(dynamicModels, catalogData?.data)
        }
      } catch {
        /* best-effort secondary details */
      }

      const result = {
        ok: true,
        plan: planDisplayName,
        user: { email: userEmail, createdAt },
        windows: { fiveHour, weekly, monthly },
        dynamicModels,
        checkedAt: Date.now(),
      }

      setBoundedCache(usageCache, cacheKey, { data: result, expiresAt: Date.now() + ttlMs, isRevalidating: false })
      return result
    } catch (err) {
      const outcome = {
        ok: false,
        error: sanitizeDiagnostic(String(err?.message || err)),
        checkedAt: Date.now(),
      }
      if (!usageCache.has(cacheKey)) {
        setBoundedCache(usageCache, cacheKey, { data: outcome, expiresAt: Date.now() + 5000, isRevalidating: false })
      } else {
        const existing = usageCache.get(cacheKey)
        if (existing) existing.isRevalidating = false
      }
      return outcome
    } finally {
      const existing = usageCache.get(cacheKey)
      if (existing) existing.isRevalidating = false
      cancel()
    }
  }

  if (!bypassCache && usageCache.has(cacheKey)) {
    const cached = usageCache.get(cacheKey)
    if (cached.expiresAt > now) {
      return cached.data
    }
    // SWR: return stale data immediately, revalidate asynchronously
    if (!cached.isRevalidating) {
      cached.isRevalidating = true
      doFetch().catch(() => { void 0 })
    }
    return cached.data
  }

  return doFetch()
}

/**
 * Health check probe with SWR caching.
 */
export async function probeHealth(baseUrl, {
  timeoutMs = DEFAULT_TIMEOUT_MS,
  fetchImpl = fetch,
  bypassCache = false,
  ttlMs = 25000,
} = {}) {
  const base = normalizeBaseUrl(baseUrl)
  if (!isSecureRemoteBaseUrl(base)) {
    return { ok: false, status: 0, latencyMs: 0, error: 'Insecure protocol: health probes require https:', checkedAt: Date.now() }
  }
  const root = base.replace(/\/api\/v1$/i, '')
  const cacheKey = `cline:health:${root}`
  const now = Date.now()

  const doProbe = async () => {
    const { signal, cancel } = abortAfter(timeoutMs)
    const start = Date.now()
    try {
      const res = await retryWithBackoff(async () => {
        return await fetchImpl(root, { method: 'HEAD', signal, keepalive: true })
      })
      const latencyMs = Date.now() - start
      const reachable = res.status > 0 && res.status < 500
      const outcome = {
        ok: reachable,
        status: res.status,
        latencyMs,
        error: reachable ? null : `HTTP status ${res.status}`,
        checkedAt: Date.now(),
      }
      setBoundedCache(probeCache, cacheKey, { data: outcome, expiresAt: Date.now() + ttlMs, isRevalidating: false })
      return outcome
    } catch (err) {
      const latencyMs = Date.now() - start
      const outcome = {
        ok: false,
        latencyMs,
        error: sanitizeDiagnostic(String(err?.message || err)),
        checkedAt: Date.now(),
      }
      if (!probeCache.has(cacheKey)) {
        setBoundedCache(probeCache, cacheKey, { data: outcome, expiresAt: Date.now() + 5000, isRevalidating: false })
      } else {
        const existing = probeCache.get(cacheKey)
        if (existing) existing.isRevalidating = false
      }
      return outcome
    } finally {
      const existing = probeCache.get(cacheKey)
      if (existing) existing.isRevalidating = false
      cancel()
    }
  }

  if (!bypassCache && probeCache.has(cacheKey)) {
    const cached = probeCache.get(cacheKey)
    if (cached.expiresAt > now) {
      return cached.data
    }
    if (!cached.isRevalidating) {
      cached.isRevalidating = true
      doProbe().catch(() => { void 0 })
    }
    return cached.data
  }

  return doProbe()
}

/**
 * Non-streaming lightweight chat completion to verify credentials and endpoint latency.
 */
export async function smokeChat(baseUrl, apiKey, {
  model = DEFAULT_MODEL_ID,
  timeoutMs = DEFAULT_SMOKE_TIMEOUT_MS,
  fetchImpl = fetch,
} = {}) {
  const base = normalizeBaseUrl(baseUrl)
  try {
    new URL(base)
  } catch (err) {
    return { ok: false, error: `Invalid baseUrl: ${err?.message || err}` }
  }
  if (!isSecureRemoteBaseUrl(base)) {
    return { ok: false, error: 'Insecure protocol: smokeChat requires https: for remote endpoints' }
  }

  if (!apiKey) {
    return { ok: false, error: 'Missing API key. Set credential or environment variable.' }
  }

  const { signal, cancel } = abortAfter(timeoutMs)
  const start = Date.now()
  try {
    const res = await fetchImpl(`${base}/chat/completions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: model || DEFAULT_MODEL_ID,
        messages: [{ role: 'user', content: 'Say pong' }],
        max_tokens: 150,
        stream: false,
      }),
      signal,
      keepalive: true,
    })

    const latencyMs = Date.now() - start
    const data = await res.json().catch(() => ({}))

    if (!res.ok) {
      const errorMsg = data?.error?.message || (typeof data?.error === 'string' ? data.error : null) || data?.message || `HTTP ${res.status}`
      return {
        ok: false,
        status: res.status,
        latencyMs,
        error: sanitizeDiagnostic(errorMsg),
      }
    }

    const payload = data?.data && typeof data.data === 'object' ? data.data : data
    const content = payload?.choices?.[0]?.message?.content || payload?.choices?.[0]?.message?.reasoning
    const promptTokens = Number(data?.usage?.prompt_tokens) || Number(payload?.usage?.prompt_tokens) || 0
    const completionTokens = Number(data?.usage?.completion_tokens) || Number(payload?.usage?.completion_tokens) || 0
    const totalTokens = Number(data?.usage?.total_tokens) || Number(payload?.usage?.total_tokens) || (promptTokens + completionTokens)
    return {
      ok: true,
      status: res.status,
      latencyMs,
      model: payload?.model || model,
      preview: typeof content === 'string' ? content.trim().slice(0, 150) : 'OK',
      promptTokens,
      completionTokens,
      totalTokens,
    }
  } catch (err) {
    const latencyMs = Date.now() - start
    return {
      ok: false,
      latencyMs,
      error: sanitizeDiagnostic(String(err?.message || err)),
    }
  } finally {
    cancel()
  }
}
