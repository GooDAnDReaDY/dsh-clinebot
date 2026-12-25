/**
 * ClinePass OpenAI-compatible transport primitives.
 *
 * This module owns the wire boundary: request construction helpers, SSE framing,
 * usage extraction, timeout/abort handling, and provider error classification.
 * It intentionally contains no account routing or DSH adapter policy.
 */

import { createRequire } from 'node:module'
import { isSecureRemoteBaseUrl } from '../http.js'

const require = createRequire(import.meta.url)
let packageVersion = '0.6.60'
try {
  packageVersion = require('../../package.json').version || packageVersion
} catch {
  /* fallback when package.json is unavailable */
}

const USER_AGENT = `@goodandready/dsh-clinebot/${packageVersion}`
const DEFAULT_CONNECT_TIMEOUT_MS = 15000
const DEFAULT_STREAM_IDLE_TIMEOUT_MS = 30000
const DEFAULT_MAX_BODY_BYTES = 10 * 1024 * 1024
const DEFAULT_MAX_SSE_EVENT_BYTES = 1024 * 1024

/**
 * Build the abort-shaped error every transport caller understands.
 * @param {string} [message]
 * @returns {Error}
 */
export function abortError(message = 'Request aborted') {
  const error = new Error(message)
  error.name = 'AbortError'
  error.code = 'ABORTED'
  return error
}

/**
 * @param {unknown} error
 * @returns {boolean}
 */
export function isAbortError(error) {
  return Boolean(error && (error.name === 'AbortError' || error.code === 'ABORTED'))
}

/**
 * Normalize an OpenAI-compatible usage payload into DSH's disjoint token buckets.
 *
 * `prompt_tokens` includes cached input, while DSH expects `inputTokens` to be
 * uncached input only. Cache read/write buckets are reported separately.
 *
 * @param {Record<string, unknown>} usage
 * @returns {{ inputTokens: number, outputTokens: number, totalTokens?: number, cacheReadTokens?: number, cacheWriteTokens?: number, reasoningTokens?: number, promptTokens: number, completionTokens: number }}
 */
export function extractUsage(usage) {
  if (!usage || typeof usage !== 'object') {
    return { inputTokens: 0, outputTokens: 0, promptTokens: 0, completionTokens: 0 }
  }
  const promptTokens = Math.max(0, Number(usage.prompt_tokens) || 0)
  const completionTokens = Math.max(0, Number(usage.completion_tokens) || 0)
  const cacheReadTokens = Math.max(0, Number(
    usage.prompt_tokens_details?.cached_tokens ||
    usage.cache_read_input_tokens ||
    usage.cached_tokens ||
    0
  ))
  const cacheWriteTokens = Math.max(0, Number(
    usage.prompt_tokens_details?.cache_write_tokens ||
    usage.cache_creation_input_tokens ||
    0
  ))
  const reasoningTokens = Math.max(0, Number(
    usage.completion_tokens_details?.reasoning_tokens ||
    usage.reasoning_tokens ||
    usage.prompt_tokens_details?.reasoning_tokens ||
    0
  ))
  const inputTokens = Math.max(0, promptTokens - cacheReadTokens - cacheWriteTokens)
  const totalTokens = Number.isFinite(Number(usage.total_tokens))
    ? Math.max(0, Number(usage.total_tokens))
    : promptTokens + completionTokens

  return {
    inputTokens,
    outputTokens: completionTokens,
    ...(totalTokens > 0 ? { totalTokens } : {}),
    ...(cacheReadTokens > 0 ? { cacheReadTokens } : {}),
    ...(cacheWriteTokens > 0 ? { cacheWriteTokens } : {}),
    ...(reasoningTokens > 0 ? { reasoningTokens } : {}),
    promptTokens,
    completionTokens,
  }
}

/**
 * Classify a non-2xx upstream response into an adapter error code.
 *
 * @param {number} status
 * @param {string} [bodyText]
 * @returns {{ code: string, retryable: boolean, message: string }}
 */
/**
 * Safely parse upstream error payloads without throwing or returning untrusted shapes.
 *
 * @param {string} [rawText]
 * @returns {{ code: string, type: string, message: string, raw: string }}
 */
function extractErrorPayload(rawText = '') {
  const text = String(rawText || '').trim()
  if (!text) {
    return { code: '', type: '', message: '', raw: '' }
  }
  if (text.startsWith('{')) {
    try {
      const parsed = JSON.parse(text)
      const err = (typeof parsed.error === 'object' && parsed.error !== null)
        ? parsed.error
        : parsed
      const code = String(err.code || parsed.code || '').trim()
      const type = String(err.type || parsed.type || '').trim()
      const message = String(err.message || parsed.message || (typeof err === 'string' ? err : '')).trim()
      return { code, type, message, raw: text }
    } catch {
      /* non-json body */
    }
  }
  return { code: '', type: '', message: text, raw: text }
}

/**
 * Sanitize error diagnostics to prevent leaking credentials, API keys, or long dumps into UI state.
 *
 * @param {string} [str]
 * @returns {string}
 */
export function sanitizeDiagnostic(str = '') {
  return String(str || '')
    .replace(/(?:Bearer\s+)[A-Za-z0-9._~+/-]+=*/gi, 'Bearer [REDACTED]')
    .replace(/\b(?:cline|sk|key|token)[-_][A-Za-z0-9_-]{8,}\b/gi, '[REDACTED_KEY]')
    .slice(0, 500)
    .trim()
}

export function classifyUpstreamStatus(status, bodyText = '') {
  const payload = extractErrorPayload(bodyText)
  const codeUpper = payload.code.toUpperCase()
  const rawClean = sanitizeDiagnostic(payload.raw)
  const msgClean = sanitizeDiagnostic(payload.message)
  const detail = msgClean || rawClean
  const lower = `${detail} ${codeUpper} ${payload.type}`.toLowerCase()

  // 1. HTTP 401 Unauthorized — strictly credential/authentication failure
  if (status === 401) {
    return {
      code: 'AUTH',
      retryable: false,
      message: `ClinePass authentication failed (HTTP 401)${detail ? `: ${detail}` : ''}`,
    }
  }

  // 2. HTTP 403 Forbidden — distinguish model entitlement, quota, proven auth, gateway and generic forbidden
  if (status === 403) {
    // 2a. Model plan entitlement / subscription tier restriction
    if (
      codeUpper === 'ENTITLEMENT_ERROR' ||
      /entitlement|not subscribed|model plan|subscription (?:required|inactive|expired|not paid)|upgrade (?:your )?plan|plan required|tier required|model not entitled/i.test(lower)
    ) {
      return {
        code: 'MODEL_UNSUPPORTED',
        retryable: true,
        message: `ClinePass model access denied (HTTP 403): ${msgClean || 'the user is not subscribed to required model plan'}`,
      }
    }

    // 2b. Quota / balance exhaustion surfaced under 403
    if (/insufficient\s+credits?|not enough\s+credits?|credit balance|out of credits|quota|usage limit/i.test(lower)) {
      return {
        code: 'INSUFFICIENT_CREDITS',
        retryable: true,
        message: `ClinePass account has insufficient credits or quota (HTTP 403)${detail ? `: ${detail}` : ''}`,
      }
    }

    // 2c. Explicit, proven credential failure on 403 (e.g. invalid/revoked/expired key)
    if (
      codeUpper === 'INVALID_API_KEY' ||
      codeUpper === 'UNAUTHENTICATED' ||
      payload.type.toLowerCase() === 'authentication_error' ||
      /invalid (?:api )?key|unauthenticated|revoked (?:api )?key|token expired|account suspended|bad credentials/i.test(lower)
    ) {
      return {
        code: 'AUTH',
        retryable: false,
        message: `ClinePass authentication failed (HTTP 403)${detail ? `: ${detail}` : ''}`,
      }
    }

    // 2d. Gateway, WAF, Cloudflare challenge, or proxy restriction
    if (/<!doctype html|<html|cloudflare|access denied|waf|geo.?block|blocked by cloudflare|security challenge|ray id/i.test(lower)) {
      return {
        code: 'GATEWAY_ERROR',
        retryable: false,
        message: 'ClinePass gateway denied access (HTTP 403)',
      }
    }

    // 2e. Generic 403 Forbidden (policy/permission denial, retaining safe upstream detail)
    return {
      code: 'FORBIDDEN',
      retryable: false,
      message: `ClinePass request forbidden (HTTP 403)${detail ? `: ${detail}` : ''}`,
    }
  }

  // 3. Rate limiting (HTTP 429)
  if (status === 429) {
    return {
      code: 'RATE_LIMIT',
      retryable: true,
      message: `ClinePass rate limit exceeded (HTTP 429)${detail ? `: ${detail}` : ''}`,
    }
  }

  // 4. Insufficient credits (HTTP 402 or explicit wording)
  if (status === 402 || /insufficient\s+credits?|not enough\s+credits?|credit balance|out of credits/i.test(lower)) {
    return {
      code: 'INSUFFICIENT_CREDITS',
      retryable: true,
      message: `ClinePass account has insufficient credits (HTTP ${status})${detail ? `: ${detail}` : ''}`,
    }
  }

  // 5. Quota exhausted
  if (/quota|usage limit/i.test(lower)) {
    return {
      code: 'QUOTA_EXCEEDED',
      retryable: true,
      message: `ClinePass quota exhausted (HTTP ${status})${detail ? `: ${detail}` : ''}`,
    }
  }

  // 6. Request size / context length
  if (status === 413 || /too large|too many (?:json )?nodes?|request body.*(?:large|exceed)|payload too large/i.test(lower)) {
    return {
      code: 'REQUEST_TOO_LARGE',
      retryable: false,
      message: `ClinePass request is too large (HTTP ${status}). Start a new session or reduce messages and images.${detail ? ` ${detail}` : ''}`,
    }
  }
  if (status === 400 && /context|too long|maximum context|token limit/i.test(lower)) {
    return {
      code: 'CONTEXT_WINDOW_EXCEEDED',
      retryable: false,
      message: `Context window exceeded (HTTP 400)${detail ? `: ${detail}` : ''}`,
    }
  }

  // 7. Upstream server errors (5xx)
  if (status >= 500) {
    return {
      code: 'PROVIDER_ERROR',
      retryable: true,
      message: `ClinePass upstream error (HTTP ${status})${detail ? `: ${detail}` : ''}`,
    }
  }

  // 8. Fallback
  return {
    code: 'UPSTREAM_ERROR',
    retryable: false,
    message: `ClinePass request failed (HTTP ${status})${detail ? `: ${detail}` : ''}`,
  }
}

/**
 * Read a response body with a hard size bound.
 *
 * @param {Response} response
 * @param {{ maxBytes?: number }} [options]
 * @returns {Promise<string>}
 */
async function readChunkWithIdle(reader, idleTimeoutMs) {
  let timer = null
  try {
    return await Promise.race([
      reader.read(),
      new Promise((_, reject) => {
        timer = setTimeout(() => {
          const error = new Error(`Upstream body idle timeout after ${idleTimeoutMs}ms`)
          error.code = 'STREAM_IDLE_TIMEOUT'
          reject(error)
        }, Math.max(1, Number(idleTimeoutMs) || DEFAULT_STREAM_IDLE_TIMEOUT_MS))
      }),
    ])
  } finally {
    if (timer) clearTimeout(timer)
  }
}

export async function readResponseText(response, {
  maxBytes = DEFAULT_MAX_BODY_BYTES,
  idleTimeoutMs = DEFAULT_STREAM_IDLE_TIMEOUT_MS,
  signal,
} = {}) {
  if (!response?.body) {
    if (typeof response?.text === 'function') return String(await response.text())
    if (typeof response?.json === 'function') return JSON.stringify(await response.json())
    return ''
  }
  const reader = response.body.getReader()
  const decoder = new TextDecoder('utf8')
  let size = 0
  let out = ''
  try {
    while (true) {
      if (signal?.aborted) throw abortError()
      const { done, value } = await readChunkWithIdle(reader, idleTimeoutMs)
      if (done) break
      size += value.byteLength
      if (size > maxBytes) {
        await reader.cancel(`body exceeded ${maxBytes} bytes`).catch((/* explicit best-effort cancel: ignore if already closed */) => { void 0 })
        throw new Error(`Upstream response exceeded ${maxBytes} bytes`)
      }
      out += decoder.decode(value, { stream: true })
    }
    out += decoder.decode()
    return out
  } catch (error) {
    await reader.cancel(error?.message || 'body read failed').catch((/* explicit best-effort cancel: ignore if already closed */) => { void 0 })
    throw error
  } finally {
    try { reader.releaseLock() } catch { /* explicit best-effort fallback: non-fatal by design */ }
  }
}

/**
 * Whether a response is an SSE stream.
 * @param {Response} response
 * @returns {boolean}
 */
export function isEventStream(response) {
  return String(response?.headers?.get?.('content-type') || '').toLowerCase().includes('text/event-stream')
}

/**
 * Send one OpenAI-compatible chat completion request.
 *
 * The connect timeout covers headers only; once headers arrive the caller owns
 * the stream and applies its own idle watchdog.
 *
 * @param {{
 *   baseUrl: string,
 *   apiKey: string,
 *   body: Record<string, unknown>,
 *   signal?: AbortSignal,
 *   connectTimeoutMs?: number,
 *   extraHeaders?: Record<string, string>,
 * }} options
 * @returns {Promise<Response>}
 */
export async function requestChatCompletion({
  baseUrl,
  apiKey,
  body,
  signal,
  connectTimeoutMs = DEFAULT_CONNECT_TIMEOUT_MS,
  extraHeaders = {},
}) {
  if (!isSecureRemoteBaseUrl(baseUrl)) {
    throw new Error('Insecure protocol: remote chat requests require https:')
  }
  const connectCtrl = new AbortController()
  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    connectCtrl.abort(abortError(`Upstream connect timeout after ${connectTimeoutMs}ms`))
  }, Math.max(1, Number(connectTimeoutMs) || DEFAULT_CONNECT_TIMEOUT_MS))
  if (typeof timer.unref === 'function') timer.unref()
  const combined = signal
    ? AbortSignal.any([signal, connectCtrl.signal])
    : connectCtrl.signal

  try {
    return await fetch(`${String(baseUrl).replace(/\/+$/, '')}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
        Accept: 'text/event-stream, application/json',
        'User-Agent': USER_AGENT,
        ...extraHeaders,
      },
      body: JSON.stringify(body),
      signal: combined,
      keepalive: true,
    })
  } catch (error) {
    if (timedOut) {
      const timeoutError = new Error(`Upstream connect timeout after ${connectTimeoutMs}ms`)
      timeoutError.code = 'CONNECT_TIMEOUT'
      timeoutError.cause = error
      throw timeoutError
    }
    throw error
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Parse one SSE block's `data:` payload.
 * @param {string} raw
 * @returns {Record<string, unknown> | { done: true } | { raw: string } | undefined}
 */
function parseSseBlock(raw) {
  const lines = String(raw || '').replace(/\r\n/g, '\n').split('\n')
  const dataLines = []
  for (const line of lines) {
    if (!line.startsWith('data:')) continue
    dataLines.push(line.slice(5).replace(/^ /, ''))
  }
  if (dataLines.length === 0) return undefined
  const data = dataLines.join('\n').trim()
  if (data === '') return undefined
  if (data === '[DONE]') return { done: true }
  try {
    return JSON.parse(data)
  } catch {
    return { raw: data }
  }
}

/**
 * Read SSE events from an OpenAI-compatible response as parsed objects.
 *
 * Yields `{ done: true }` for `[DONE]`, parsed JSON objects otherwise, and
 * `{ raw }` for unrecognized non-JSON payloads. Throws an abort-shaped error
 * when the caller signal aborts, and a `STREAM_IDLE_TIMEOUT` error when no
 * bytes arrive for `idleTimeoutMs`.
 *
 * @param {Response} response
 * @param {{ signal?: AbortSignal, idleTimeoutMs?: number }} [options]
 * @returns {AsyncGenerator<Record<string, unknown> | { done: true } | { raw: string }>}
 */
export async function* readSseEvents(response, {
  signal,
  idleTimeoutMs = DEFAULT_STREAM_IDLE_TIMEOUT_MS,
  maxEventBytes = DEFAULT_MAX_SSE_EVENT_BYTES,
} = {}) {
  if (!response?.body) return
  const reader = response.body.getReader()
  const decoder = new TextDecoder('utf8')
  let buffer = ''
  let settled = false

  const readWithIdle = () => readChunkWithIdle(reader, idleTimeoutMs)

  try {
    while (true) {
      if (signal?.aborted) {
        try { await reader.cancel('aborted') } catch { /* explicit best-effort fallback: non-fatal by design */ }
        throw abortError()
      }
      const { done, value } = await readWithIdle()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      buffer = buffer.replace(/\r\n/g, '\n')
      let boundary = buffer.indexOf('\n\n')
      while (boundary >= 0) {
        const block = buffer.slice(0, boundary)
        if (block.length > maxEventBytes) {
          throw new Error(`SSE event exceeded ${maxEventBytes} bytes`)
        }
        buffer = buffer.slice(boundary + 2)
        const parsed = parseSseBlock(block)
        if (parsed !== undefined) yield parsed
        boundary = buffer.indexOf('\n\n')
      }
      if (buffer.length > maxEventBytes) {
        throw new Error(`SSE event exceeded ${maxEventBytes} bytes`)
      }
    }
    buffer += decoder.decode()
    const tail = parseSseBlock(buffer)
    if (tail !== undefined) yield tail
  } catch (error) {
    settled = true
    try { await reader.cancel(error?.message || 'stream error') } catch { /* explicit best-effort fallback: non-fatal by design */ }
    if (signal?.aborted) throw abortError()
    throw error
  } finally {
    // A consumer can stop at [DONE] without any error; drain the body so the
    // socket is released instead of waiting for GC (#346).
    if (!settled) {
      try { await reader.cancel('stream complete') } catch { /* explicit best-effort fallback: non-fatal by design */ }
    }
    try { reader.releaseLock() } catch { /* explicit best-effort fallback: non-fatal by design */ }
  }
}
