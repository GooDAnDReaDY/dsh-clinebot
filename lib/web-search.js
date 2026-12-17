/**
 * ClineBot Native WebSearchProvider for ctx.web (Issue #233)
 *
 * Implements DSH WebSearchProvider contract so the model-facing
 * web_search tool can search the web via ClinePass upstream.
 */

import { isSecureRemoteBaseUrl } from './http.js'
import { readResponseText } from './transport/cline-transport.js'

export const CLINEBOT_SEARCH_PROVIDER_ID = 'clinebot'
const WEB_SEARCH_TIMEOUT_MS = 15000
const WEB_SEARCH_MAX_BYTES = 2 * 1024 * 1024

function clampNumResults(maxResults) {
  const n = Number(maxResults)
  if (Number.isNaN(n) || n <= 0) return 5
  return Math.max(1, Math.min(10, Math.round(n)))
}

function toSource(result) {
  if (!result || typeof result !== 'object') return null
  const url = String(result.url || '').trim()
  if (!url) return null
  const title = String(result.title || '').trim()
  const snippet = String(result.snippet || '').trim()
  return {
    url,
    ...(title ? { title } : {}),
    ...(snippet ? { snippet } : {}),
  }
}

export class ClineBotSearchProvider {
  constructor(deps) {
    this.deps = deps || {}
    this.logger = this.deps.logger
    this.id = CLINEBOT_SEARCH_PROVIDER_ID
  }

  available() {
    const base = this.deps.getBaseUrl ? this.deps.getBaseUrl() : 'https://api.cline.bot/api/v1'
    return Boolean(base && typeof base === 'string' && isSecureRemoteBaseUrl(base))
  }

  async search(request, signal) {
    if (signal?.aborted) {
      const err = new Error('ClineBot web search aborted')
      err.name = 'AbortError'
      throw err
    }

    const query = String(request?.query || '').trim()
    if (!query) return { sources: [] }

    const baseUrl = (this.deps.getBaseUrl ? this.deps.getBaseUrl() : 'https://api.cline.bot/api/v1').replace(/\/+$/, '')
    if (!isSecureRemoteBaseUrl(baseUrl)) {
      this.logger?.warn?.('[dsh-clinebot] ClineBot web search skipped: baseUrl must be https or loopback')
      return { sources: [] }
    }
    const key = this.deps.getApiKey ? await this.deps.getApiKey() : ''
    const endpoint = `${baseUrl}/alpha/web-search`
    const numResults = clampNumResults(request?.maxResults)

    const fetchImpl = this.deps.fetchImpl || fetch
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), WEB_SEARCH_TIMEOUT_MS)
    if (typeof timer.unref === 'function') timer.unref()
    const requestSignal = signal ? AbortSignal.any([signal, controller.signal]) : controller.signal

    try {
      const resp = await fetchImpl(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(key ? { Authorization: `Bearer ${key}` } : {}),
          'x-cli-environment': 'production',
        },
        body: JSON.stringify({ query, numResults }),
        signal: requestSignal,
      })

      if (!resp.ok) {
        this.logger?.warn?.(`[dsh-clinebot] ClineBot web search failed: HTTP ${resp.status}`)
        return { sources: [] }
      }

      const text = await readResponseText(resp, {
        maxBytes: WEB_SEARCH_MAX_BYTES,
        idleTimeoutMs: WEB_SEARCH_TIMEOUT_MS,
        signal: requestSignal,
      }).catch(() => '')
      let data = {}
      try { data = JSON.parse(text || '{}') } catch { data = {} }
      const rawResults = Array.isArray(data?.results) ? data.results : []
      const sources = rawResults.map(toSource).filter(Boolean)
      return { sources }
    } catch (err) {
      if (signal?.aborted || err.name === 'AbortError') throw err
      this.logger?.warn?.(`[dsh-clinebot] ClineBot web search failed: ${err?.message || err}`)
      return { sources: [] }
    } finally {
      clearTimeout(timer)
    }
  }
}
