import { resolveKeyValue, usageCache, clearUsageCache, clearProbeCache, DEFAULT_API_KEY_ENV, DEFAULT_BASE_URL, buildUsageCacheKey } from './cline-client.js'
import { safeDict } from './safe-dict.js'
import { service } from './services.js'

/**
 * Resolve all accounts in pool with their status and keys.
 */
function textSetting(value) {
  let current = value
  while (current && typeof current === 'object' && !Array.isArray(current) && typeof current.get === 'function') {
    current = current.get()
  }
  return typeof current === 'string' ? current.trim() : ''
}

function arraySetting(value) {
  let current = value
  while (current && typeof current === 'object' && !Array.isArray(current) && typeof current.get === 'function') {
    current = current.get()
  }
  return Array.isArray(current) ? current : []
}

function toPlainSnapshot(cfg) {
  if (!cfg || typeof cfg !== 'object') return cfg
  const out = safeDict()
  for (const [k, v] of Object.entries(cfg)) {
    let cur = v
    while (cur && typeof cur === 'object' && !Array.isArray(cur) && typeof cur.get === 'function') {
      cur = cur.get()
    }
    out[k] = cur
  }
  return out
}

/** Cached quota data, or null once its TTL elapsed (stale routing skews least-used). */
function cachedUsageData(cacheKey) {
  const entry = usageCache.get(cacheKey)
  if (!entry || (entry.expiresAt && entry.expiresAt <= Date.now())) return null
  return entry.data
}

export function getAccountQuotaSnapshot(accValue, baseUrl = DEFAULT_BASE_URL) {
  if (!accValue || typeof accValue !== 'string') return null
  const cacheKey = buildUsageCacheKey(baseUrl, accValue)
  const cached = cachedUsageData(cacheKey)
  if (!cached?.windows) return null

  const now = Date.now()
  const evaluateWindow = (w) => {
    if (!w || typeof w.percentUsed !== 'number') return null
    if (w.resetsAt) {
      const resetTime = new Date(w.resetsAt).getTime()
      if (!Number.isNaN(resetTime) && now >= resetTime) {
        return 0
      }
    }
    return w.percentUsed
  }

  const fh = evaluateWindow(cached.windows.fiveHour)
  const wk = evaluateWindow(cached.windows.weekly)
  const mo = evaluateWindow(cached.windows.monthly)

  const activePcts = [fh, wk, mo].filter((p) => typeof p === 'number')
  const percentUsed = activePcts.length > 0 ? Math.max(...activePcts) : null

  return {
    percentUsed,
    fiveHour: fh,
    weekly: wk,
    monthly: mo,
    raw: cached,
  }
}

export async function resolveAccountPool(ctx, cfg) {
  const baseUrl = textSetting(cfg?.baseUrl) || DEFAULT_BASE_URL
  const apiKeyEnv = textSetting(cfg?.apiKeyEnv) || DEFAULT_API_KEY_ENV
  const defaultSlot = {
    id: 'default',
    label: 'Default',
    apiKeyEnv,
  }
  const accounts = arraySetting(cfg?.accounts)
  const allSlots = [defaultSlot, ...accounts]
  const activeAccount = textSetting(cfg?.activeAccount)
  const resolved = []

  for (let i = 0; i < allSlots.length; i++) {
    const slot = allSlots[i]
    const envName = textSetting(slot.apiKeyEnv) || (i === 0 ? apiKeyEnv : `CLINEBOT_API_KEY_${i + 1}`)
    const keyInfo = await resolveKeyValue(ctx, envName)
    const slotId = slot.id || (i === 0 ? 'default' : `account-${i + 1}`)
    const isPinned = Boolean(
      activeAccount &&
      activeAccount !== 'auto' &&
      (activeAccount === envName || activeAccount === slotId)
    )
    const quota = keyInfo.value ? getAccountQuotaSnapshot(keyInfo.value, baseUrl) : null
    resolved.push({
      id: slotId,
      label: textSetting(slot.label) || (i === 0 ? 'Default' : `Account ${i + 1}`),
      apiKeyEnv: envName,
      present: Boolean(keyInfo.value),
      source: keyInfo.source,
      value: keyInfo.value,
      isPinned,
      percentUsed: typeof quota?.percentUsed === 'number' ? quota.percentUsed : null,
      quota,
    })
  }

  return resolved
}

/**
 * Check if a cached quota entry is currently exhausted.
 * Checks 5-hour rolling limit and verifies if resetsAt timestamp has already elapsed.
 */
export function isAccountQuotaExhausted(usage) {
  if (!usage?.windows?.fiveHour) return false
  const fiveHour = usage.windows.fiveHour
  if (typeof fiveHour.percentUsed !== 'number' || fiveHour.percentUsed < 95) {
    return false
  }
  // Auto-recovery: if resetsAt is present and in the past, the account is recovered
  if (fiveHour.resetsAt) {
    const resetTime = new Date(fiveHour.resetsAt).getTime()
    if (!Number.isNaN(resetTime) && Date.now() >= resetTime) {
      return false
    }
  }
  return true
}

/**
 * Smart Quota-Aware Failover: rotates active account upon 429 or quota exhaustion.
 * Prioritizes accounts with lowest percentUsed and respects resetsAt recovery.
 */
export async function rotateToNextAccount(ctx, cfg, reason = 'rate_limit', settingsApi = null) {
  const baseUrl = textSetting(cfg?.baseUrl) || DEFAULT_BASE_URL
  const pool = await resolveAccountPool(ctx, cfg)
  const configured = pool.filter((acc) => acc.present && acc.value)
  if (configured.length <= 1) {
    return { rotated: false, reason, message: 'Pool has only 1 configured account' }
  }

  const active = textSetting(cfg?.activeAccount) || configured[0].apiKeyEnv
  const currentIndex = configured.findIndex((acc) => acc.apiKeyEnv === active)

  // Candidate pool excluding current account if possible
  const candidates = configured.filter((acc) => acc.apiKeyEnv !== active)
  if (!candidates.length) {
    return { rotated: false, reason, message: 'No alternative accounts configured' }
  }

  // Assess candidate selection according to accountMode
  const mode = cfg?.accountMode === 'round_robin' ? 'round_robin' : 'least_used'
  let bestCandidate = null
  let lowestUsagePct = Infinity

  if (mode !== 'round_robin') {
    for (const cand of candidates) {
      const cacheKey = buildUsageCacheKey(baseUrl, cand.value)
      const cached = cachedUsageData(cacheKey)
      const isExhausted = isAccountQuotaExhausted(cached)

      if (!isExhausted) {
        const pct = cached?.windows?.fiveHour?.percentUsed ?? 50
        if (pct < lowestUsagePct) {
          lowestUsagePct = pct
          bestCandidate = cand
        }
      }
    }
  }

  // Fallback if all candidates are exhausted/uncached or mode is round-robin: pick next candidate
  const nextAcc = bestCandidate || candidates[currentIndex % candidates.length] || candidates[0]

  const prevActive = String(cfg.activeAccount || cfg.apiKeyEnv || "").trim()
  const nextActive = String(nextAcc.apiKeyEnv || "").trim()
  const isDifferent = nextActive !== prevActive

  let updated = false
  if (typeof settingsApi?.mutate === 'function') {
    try {
      await settingsApi.mutate((current) => {
        const different = String(current.activeAccount || '') !== nextActive
        return {
          activeAccount: nextAcc.apiKeyEnv,
          ...(different ? { dynamicModels: [], planSyncedAt: 0 } : {}),
        }
      })
      updated = true
    } catch (err) {
      ctx?.logger?.warn?.('[dsh-clinebot] Failed to persist rotated activeAccount via settingsApi: ' + (err?.message || err))
    }
  } else if (settingsApi?.replace) {
    try {
      const next = {
        ...toPlainSnapshot(cfg),
        activeAccount: nextAcc.apiKeyEnv,
        dynamicModels: isDifferent ? [] : (cfg.dynamicModels || []),
        planSyncedAt: isDifferent ? 0 : Number(cfg.planSyncedAt || 0),
      }
      await settingsApi.replace(next)
      updated = true
    } catch (err) {
      ctx?.logger?.warn?.('[dsh-clinebot] Failed to persist rotated activeAccount via settingsApi: ' + (err?.message || err))
    }
  } else {
    const settings = service(ctx, 'settings')
    if (settings?.mutate) {
      try {
        const ops = [
          { op: 'set', path: ['activeAccount'], value: nextAcc.apiKeyEnv },
        ]
        if (isDifferent) {
          ops.push({ op: 'set', path: ['dynamicModels'], value: [] })
          ops.push({ op: 'set', path: ['planSyncedAt'], value: 0 })
        }
        await settings.mutate('dsh-clinebot', ops)
        updated = true
      } catch (err) {
        ctx?.logger?.warn?.('[dsh-clinebot] Failed to persist rotated activeAccount via settings.mutate: ' + (err?.message || err))
      }
    }
  }

  if (!updated) {
    return {
      rotated: false,
      previousAccount: active,
      activeAccount: active,
      reason: 'failed_to_persist',
      message: 'Failed to persist rotated activeAccount to settings',
      updatedSettings: false,
    }
  }

  // Reset cached quota and host probes so new account immediately revalidates
  clearUsageCache()
  clearProbeCache()

  const result = {
    rotated: true,
    previousAccount: active,
    activeAccount: nextAcc.apiKeyEnv,
    reason,
    updatedSettings: true,
  }

  setLastRotation({
    at: Date.now(),
    reason,
    from: active,
    to: nextAcc.apiKeyEnv,
  })

  return result
}

let lastRotation = null

export function getLastRotation() {
  return lastRotation
}

function setLastRotation(info) {
  lastRotation = info
}


