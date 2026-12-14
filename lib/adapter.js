/**
 * ClineBot provider adapter for DSH's `ctx.llm` seam.
 *
 * The adapter replaces the previous `llm-pi-ai` + loopback-proxy transport for
 * DSH chat. It owns the OpenAI-compatible wire call, multi-account rotation,
 * pre-first-token failover, usage accounting, and model metadata.
 */

import { LlmAdapter, LlmError, ReasoningEffortId } from '@deepseek-ai/dsh-llm'
import { publicConfig, normalizeRetryMaxRetries, DEFAULT_RETRY_MAX_RETRIES } from './config.js'
import { getAllModels, findModel, formatModelDescription } from './models.js'
import { resolveAccountPool } from './account-pool.js'
import { resolveSessionAccount, markAccountCooldown } from './session-router.js'
import { recordAttemptTelemetry } from './adapter-telemetry.js'
import { getBudgetSpend } from './stats-storage.js'
import { budgetStatus, budgetErrorMessage } from './budget.js'
import { buildOpenAiPayload } from './adapter-messages.js'
import { optimizePromptCacheAndBudget } from './multimodal-budget.js'
import { makeRequestBody } from './adapter-body.js'
import { prependAsync, isContentChunk, retryAfterMs, reasoningEfforts, reasoningLabel, attachmentStore } from './adapter-helpers.js'
import { streamJsonCompletion, streamOpenAiChunks } from './adapter-stream.js'
import {
  abortError,
  classifyUpstreamStatus,
  isAbortError,
  isEventStream,
  readResponseText,
  readSseEvents,
  requestChatCompletion,
} from './transport/cline-transport.js'

const PROVIDER_NAME = 'ClineBot (ClinePass)'
const DEFAULT_CONTEXT_WINDOW = 200000
const DEFAULT_MAX_TOKENS = 8192
const COOLDOWN_MS = 60000
const CREDIT_COOLDOWN_MS = 5 * 60 * 1000
const AUTH_COOLDOWN_MS = 5 * 60 * 1000

export class ClineBotAdapter extends LlmAdapter {
  /**
   * @param {{
   *   ctx: object,
   *   live: () => Record<string, unknown>,
   *   resolveAttachments?: () => unknown,
   *   logger?: { warn?: Function, info?: Function },
   * }} deps
   */
  constructor({ ctx, live, resolveAttachments, logger }) {
    super()
    this.ctx = ctx
    this.live = live
    this.resolveAttachments = resolveAttachments
    this.logger = logger
  }

  /** @param {string} provider */
  providerInfo(provider) {
    return { id: provider, name: PROVIDER_NAME }
  }

  /**
   * Report the retry budget captured with this provider route.
   *
   * DSH resolves this once per route registration, so a settings change only
   * takes effect after `lib/index.js` atomically replaces the route. Reading the
   * live configuration can fail while the settings namespace is still loading,
   * and a throw here would abort the whole registration, so fall back to the
   * default budget instead.
   * @param {string} _provider
   */
  providerRetryPolicy(_provider) {
    let maxRetries = DEFAULT_RETRY_MAX_RETRIES
    try {
      maxRetries = normalizeRetryMaxRetries(publicConfig(this.live())?.retryMaxRetries)
    } catch {
      /* keep the default budget while settings are unavailable */
    }
    return {
      mode: 'normal',
      maxRetries,
      retryableCodes: ['RATE_LIMIT', 'TRANSPORT_ERROR', 'PROVIDER_ERROR', 'STREAM_IDLE_TIMEOUT'],
      initialDelayMs: 500,
      maxDelayMs: 5000,
      jitterRatio: 0.1,
    }
  }

  /**
   * @param {string} provider
   * @returns {Promise<Array<Record<string, unknown>>>}
   */
  async listModels(provider) {
    const pub = publicConfig(this.live())
    const all = getAllModels(pub.dynamicModels, pub.modelContextOverrides, pub.customModels)
    const disabled = new Set(pub.disabledModels || [])
    const visible = new Set(pub.visibleModels || [])
    return all
      .filter((model) => model && model.id)
      .filter((model) => !disabled.has(model.id))
      .filter((model) => visible.size === 0 || visible.has(model.id))
      .filter((model) => !pub.filterModelsByPlan || model.inPlan !== false)
      .map((model) => ({
        provider,
        id: model.id,
        name: model.name || model.id,
        description: formatModelDescription(model),
        inputModalities: model.input?.includes('image') ? ['text', 'image'] : ['text'],
      }))
  }

  /**
   * @param {string} provider
   * @param {string} model
   * @param {AbortSignal} [_signal]
   * @returns {Promise<Record<string, unknown>>}
   */
  async resolveModel(provider, model, _signal) {
    return this.resolveModelFromConfig(this.live(), provider, model)
  }

  /**
   * @param {Record<string, unknown>} cfg
   * @param {string} provider
   * @param {string} model
   * @returns {Record<string, unknown>}
   */
  resolveModelFromConfig(cfg, provider, model) {
    const pub = publicConfig(cfg)
    const found = findModel(model, pub.dynamicModels, pub.modelContextOverrides, pub.customModels)
    const info = {
      provider,
      id: model,
      name: found?.name || model,
      ...(found?.description ? { description: formatModelDescription(found) } : {}),
      inputModalities: found?.input?.includes('image') ? ['text', 'image'] : ['text'],
      context: {
        contextWindow: Number.isFinite(Number(found?.contextLength)) && Number(found.contextLength) > 0
          ? Number(found.contextLength)
          : DEFAULT_CONTEXT_WINDOW,
      },
      defaultMaxTokens: Number.isFinite(Number(found?.maxTokens)) && Number(found.maxTokens) > 0
        ? Number(found.maxTokens)
        : DEFAULT_MAX_TOKENS,
    }

    const efforts = reasoningEfforts(found?.reasoningEfforts)
    if (efforts.length > 0) {
      const defaultEffort = String(pub.modelReasoningDefaults?.[model] || '').trim().toLowerCase()
      info.reasoning = {
        efforts: efforts.map((id) => ({ id: ReasoningEffortId(id), name: reasoningLabel(id) })),
        ...(efforts.includes(defaultEffort) ? { defaultEffort: ReasoningEffortId(defaultEffort) } : {}),
      }
    }
    return info
  }

  /**
   * @param {string} provider
   * @param {string} model
   * @param {AbortSignal} [signal]
   * @returns {Promise<{ model: Record<string, unknown>, stream: (options: Record<string, unknown>) => AsyncIterable<Record<string, unknown>> }>}
   */
  async prepareCall(provider, model, signal) {
    signal?.throwIfAborted?.()
    const cfg = this.live()
    const info = this.resolveModelFromConfig(cfg, provider, model)
    return {
      model: info,
      stream: (options) => this.streamWithConfig(options, cfg),
    }
  }

  /**
   * @param {Record<string, unknown>} options
   * @returns {AsyncIterable<Record<string, unknown>>}
   */
  stream(options) {
    return this.streamWithConfig(options, this.live())
  }

  /**
   * @param {Record<string, unknown>} options
   * @param {Record<string, unknown>} cfg
   * @returns {AsyncGenerator<Record<string, unknown>>}
   */
  async *streamWithConfig(options, cfg) {
    const pub = publicConfig(cfg)
    if (!pub.enabled) {
      throw new LlmError('ClineBot provider is disabled', 'PROVIDER_DISABLED')
    }
    const budget = budgetStatus(pub, getBudgetSpend())
    if (budget.blocked) {
      throw new LlmError(budgetErrorMessage(budget), 'BUDGET_EXCEEDED')
    }

    const signal = options.signal
    const sessionId = options.sessionId ? String(options.sessionId) : ''
    const model = String(options.model || pub.defaultModel || '')
    const pool = await resolveAccountPool(this.ctx, cfg)
    const configured = pool.filter((account) => account && account.present && account.value)
    if (configured.length === 0) {
      throw new LlmError(
        'No ClinePass API keys are configured. Add a key in Settings -> ClineBot.',
        'MISSING_CREDENTIAL',
      )
    }

    const attachments = this.resolveAttachments
      ? this.resolveAttachments()
      : attachmentStore(this.ctx)
    const maxPayloadBytes = Number(pub.maxPayloadMb || 40) * 1024 * 1024
    let optimized = optimizePromptCacheAndBudget(options.messages, {
      offloadSeenImages: pub.offloadSeenImages,
      maxPayloadBytes,
    })
    const requestOptions = { ...options, offloadedImages: optimized.offloadedCount }
    let payload = await buildOpenAiPayload({
      ...options,
      messages: optimized.messages,
      model,
      signal,
    }, { attachments })

    const found = findModel(model, pub.dynamicModels, pub.modelContextOverrides, pub.customModels)
    const modelMax = Number.isFinite(Number(found?.maxTokens)) && Number(found.maxTokens) > 0
      ? Number(found.maxTokens)
      : DEFAULT_MAX_TOKENS
    const requestedMax = Number.isFinite(Number(options.maxTokens)) && Number(options.maxTokens) > 0
      ? Number(options.maxTokens)
      : undefined
    let maxTokens
    if (pub.maxOutputTokens === 0) {
      // Explicit zero is the "omit max_tokens" sentinel.
      maxTokens = undefined
    } else if (Number.isFinite(Number(pub.maxOutputTokens)) && Number(pub.maxOutputTokens) > 0) {
      maxTokens = Math.min(requestedMax ?? modelMax, Number(pub.maxOutputTokens), modelMax)
    } else {
      maxTokens = Math.min(requestedMax ?? modelMax, modelMax)
    }

    const reasoningEffort = options.reasoningEffort
      ? String(options.reasoningEffort)
      : (pub.modelReasoningDefaults?.[model] || undefined)
    const temperature = options.temperature !== undefined ? options.temperature : found?.temperature
    const topP = options.topP !== undefined
      ? options.topP
      : (options.top_p !== undefined ? options.top_p : found?.topP)
    const stop = options.stop !== undefined ? options.stop : found?.stop

    let body = makeRequestBody({ model, payload, maxTokens, temperature, topP, stop, reasoningEffort, sessionId })
    if (Buffer.byteLength(JSON.stringify(body), 'utf8') > maxPayloadBytes) {
      const allImagesOffloaded = optimizePromptCacheAndBudget(optimized.messages, {
        offloadSeenImages: false,
        maxPayloadBytes: 0,
      })
      if (allImagesOffloaded.offloadedCount > 0) {
        optimized = allImagesOffloaded
        requestOptions.offloadedImages += allImagesOffloaded.offloadedCount
        payload = await buildOpenAiPayload({
          ...options,
          messages: optimized.messages,
          model,
          signal,
        }, { attachments })
        body = makeRequestBody({ model, payload, maxTokens, temperature, topP, stop, reasoningEffort, sessionId })
      }
    }
    if (Buffer.byteLength(JSON.stringify(body), 'utf8') > maxPayloadBytes) {
      throw new LlmError('ClinePass request is too large after image offload. Start a new session or reduce messages and tools.', 'REQUEST_TOO_LARGE')
    }

    const extraHeaders = sessionId
      ? { 'x-dsh-session-id': sessionId, 'x-session-id': sessionId }
      : {}

    const maxAttempts = configured.length
    let lastError = null

    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      if (signal?.aborted) throw abortError()
      const route = resolveSessionAccount(
        sessionId,
        pool,
        pub.activeAccount,
        pub.accountMode,
        model,
        pub.modelRoutes,
      )
      const account = route.account
      if (!account?.value) {
        lastError = new LlmError('No available ClinePass API key for this session', 'MISSING_CREDENTIAL')
        continue
      }
      const accountId = account.apiKeyEnv || account.id || account.label
      const startedAt = Date.now()
      let ttftMs = null
      let usage = null

      let response
      try {
        const reqFn = typeof this.requestChatCompletion === 'function' ? this.requestChatCompletion : requestChatCompletion
        response = await reqFn({
          baseUrl: pub.baseUrl,
          apiKey: account.value,
          body,
          signal,
          connectTimeoutMs: pub.timeoutMs,
          extraHeaders,
        })
      } catch (error) {
        if (isAbortError(error) || signal?.aborted) throw abortError()
        lastError = this.transportError(error, 'ClinePass connection failed')
        this.recordAttempt({
          pub,
          accountId,
          model,
          usage,
          isError: true,
          is429: false,
          ttftMs,
          latencyMs: Date.now() - startedAt,
          options: requestOptions,
        })
        // Cool down even on the last attempt: a single-account install must not
        // hammer a throttled key on the very next turn (#341).
        markAccountCooldown(accountId, COOLDOWN_MS, null, 'upstream_timeout')
        if (attempt + 1 < maxAttempts) continue
        throw lastError
      }

      if (!response.ok) {
        const text = await readResponseText(response, {
          idleTimeoutMs: Math.min(pub.timeoutMs || 5000, 5000),
        }).catch(() => '')
        const classified = classifyUpstreamStatus(response.status, text)
        const retryAfter = retryAfterMs(response.headers)
        lastError = new LlmError(classified.message, classified.code, {
          status: response.status,
          ...(retryAfter ? { providerRetryAfterMs: retryAfter } : {}),
        })
        this.recordAttempt({
          pub,
          accountId,
          model,
          usage,
          isError: true,
          is429: response.status === 429 || classified.code === 'RATE_LIMIT',
          ttftMs,
          latencyMs: Date.now() - startedAt,
          options: requestOptions,
        })
        // A credential failure is scoped to the account, not to the request: with
        // a pool, a revoked key must rotate instead of aborting the turn (#343).
        const accountScoped = classified.code === 'AUTH'
        if (classified.retryable || accountScoped) {
          const isCredit = classified.code === 'INSUFFICIENT_CREDITS'
          const isModelPlan = classified.code === 'MODEL_UNSUPPORTED'
          markAccountCooldown(
            accountId,
            accountScoped
              ? AUTH_COOLDOWN_MS
              : ((isCredit || isModelPlan) ? CREDIT_COOLDOWN_MS : (retryAfter || COOLDOWN_MS)),
            accountScoped
              ? null
              : ((isCredit || isModelPlan) ? null : (retryAfter ? Date.now() + retryAfter : null)),
            accountScoped
              ? 'upstream_auth'
              : (isModelPlan ? 'entitlement_error' : (isCredit ? 'insufficient_credits' : `upstream_${response.status}`)),
            accountScoped ? '' : ((isCredit || isModelPlan) ? model : ''),
          )
          if (attempt + 1 < maxAttempts) continue
        }
        throw lastError
      }

      const onUsage = (nextUsage) => {
        usage = nextUsage
      }
      const onFirstToken = () => {
        if (ttftMs === null) ttftMs = Date.now() - startedAt
      }

      let clientCommitted = false
      try {
        if (isEventStream(response)) {
          const events = readSseEvents(response, {
            signal,
            idleTimeoutMs: pub.streamIdleTimeoutMs,
          })
          const first = await events.next()
          if (first.done) {
            throw new LlmError('ClinePass returned an empty stream', 'EMPTY_RESPONSE')
          }
          const firstEvent = first.value
          if (firstEvent && typeof firstEvent === 'object' && 'error' in firstEvent) {
            const providerError = firstEvent.error || {}
            throw new LlmError(
              String(providerError.message || 'ClinePass stream returned an error'),
              String(providerError.code || 'PROVIDER_ERROR'),
              Number.isFinite(Number(providerError.status)) ? { status: Number(providerError.status) } : {},
            )
          }
          if (firstEvent && typeof firstEvent === 'object' && firstEvent.done === true) {
            throw new LlmError('ClinePass returned an empty stream', 'EMPTY_RESPONSE')
          }

          const iterator = streamOpenAiChunks(
            prependAsync(firstEvent, events),
            { signal, onUsage, onFirstToken },
          )
          const buffered = []
          let committed = false
          let terminal = null
          while (true) {
            const next = await iterator.next()
            if (next.done) break
            buffered.push(next.value)
            if (isContentChunk(next.value)) {
              committed = true
              break
            }
            if (next.value?.type === 'finish') {
              terminal = next.value
              break
            }
          }

          if (!committed) {
            const failure = terminal?.reason?.failure
            throw new LlmError(
              String(failure?.message || 'ClinePass returned no content before finishing'),
              String(failure?.code || 'EMPTY_RESPONSE'),
            )
          }

          let lastFinishChunk = null
          for (const chunk of buffered) {
            clientCommitted = true
            if (chunk?.type === 'finish') lastFinishChunk = chunk
            yield chunk
          }
          for await (const chunk of iterator) {
            clientCommitted = true
            if (chunk?.type === 'finish') lastFinishChunk = chunk
            yield chunk
          }

          const wasAborted = lastFinishChunk?.reason?.kind === 'aborted'
          const wasError = lastFinishChunk?.reason?.kind === 'error'
          this.recordAttempt({
            pub,
            accountId,
            model,
            usage,
            isError: wasError,
            is429: false,
            ttftMs,
            latencyMs: Date.now() - startedAt,
            options: requestOptions,
            aborted: wasAborted,
          })
          return
        }

        // Fallback for deployments that ignore `stream: true`.
        const text = await readResponseText(response, {
          idleTimeoutMs: pub.streamIdleTimeoutMs,
          signal,
        })
        let json
        try {
          json = JSON.parse(text)
        } catch {
          throw new LlmError('ClinePass returned a non-JSON completion', 'PROVIDER_ERROR')
        }
        let committed = false
        let lastJsonFinish = null
        for await (const chunk of streamJsonCompletion(json, { onUsage, onFirstToken })) {
          if (isContentChunk(chunk)) committed = true
          clientCommitted = true
          if (chunk?.type === 'finish') lastJsonFinish = chunk
          yield chunk
        }
        if (!committed) {
          throw new LlmError('ClinePass returned an empty completion', 'EMPTY_RESPONSE')
        }
        const wasJsonAborted = lastJsonFinish?.reason?.kind === 'aborted'
        const wasJsonError = lastJsonFinish?.reason?.kind === 'error'
        this.recordAttempt({
          pub,
          accountId,
          model,
          usage,
          isError: wasJsonError,
          is429: false,
          ttftMs,
          latencyMs: Date.now() - startedAt,
          options: requestOptions,
          aborted: wasJsonAborted,
        })
        return
      } catch (error) {
        if (isAbortError(error) || signal?.aborted) {
          this.recordAttempt({
            pub,
            accountId,
            model,
            usage,
            isError: true,
            ttftMs,
            latencyMs: Date.now() - startedAt,
            options: requestOptions,
            aborted: true,
          })
          throw abortError()
        }
        const normalized = error instanceof LlmError
          ? error
          : this.transportError(error, 'ClinePass stream failed')
        const retryable = normalized.code === 'RATE_LIMIT'
          || normalized.code === 'PROVIDER_ERROR'
          || normalized.code === 'TRANSPORT_ERROR'
          || normalized.code === 'STREAM_IDLE_TIMEOUT'
          || normalized.code === 'EMPTY_RESPONSE'
          || normalized.code === 'INSUFFICIENT_CREDITS'
          || normalized.code === 'QUOTA_EXCEEDED'
          || normalized.code === 'MODEL_UNSUPPORTED'
        lastError = normalized
        // Record before rotating: the upstream already consumed these tokens (#347).
        this.recordAttempt({
          pub,
          accountId,
          model,
          usage,
          isError: true,
          is429: normalized.code === 'RATE_LIMIT',
          ttftMs,
          latencyMs: Date.now() - startedAt,
          options: requestOptions,
        })
        if (retryable) {
          const isCredit = normalized.code === 'INSUFFICIENT_CREDITS'
          const isModelPlan = normalized.code === 'MODEL_UNSUPPORTED'
          markAccountCooldown(
            accountId,
            (isCredit || isModelPlan) ? CREDIT_COOLDOWN_MS : COOLDOWN_MS,
            null,
            isModelPlan ? 'entitlement_error' : (isCredit ? 'insufficient_credits' : 'upstream_pre_token_error'),
            (isCredit || isModelPlan) ? model : '',
          )
          // Cool down even on the last attempt and after the client committed:
          // a single-account install must not hammer a throttled key next turn (#341).
          if (!clientCommitted && attempt + 1 < maxAttempts) continue
        }
        throw normalized
      }
    }

    throw lastError || new LlmError('All ClinePass accounts failed', 'PROVIDER_ERROR')
  }

  /**
   * Convert an unknown transport failure into `LlmError`.
   * @param {unknown} error
   * @param {string} fallbackMessage
   * @returns {LlmError}
   */
  transportError(error, fallbackMessage) {
    const message = String(error?.message || error || fallbackMessage)
    const code = String(error?.code || 'TRANSPORT_ERROR')
    return new LlmError(message, code === 'CONNECT_TIMEOUT' ? 'TRANSPORT_ERROR' : code)
  }

  /**
   * Record one attempt's session and persistent telemetry.
   * @param {{
   *   pub: Record<string, unknown>,
   *   accountId: string,
   *   model: string,
   *   usage: ReturnType<typeof import('./transport/cline-transport.js').extractUsage> | null,
   *   isError: boolean,
   *   is429?: boolean,
   *   ttftMs: number | null,
   *   latencyMs: number,
   *   aborted?: boolean,
   *   options: Record<string, unknown>,
   * }} entry
   */
  recordAttempt(entry) {
    recordAttemptTelemetry({
      ...entry,
      offloadedImages: entry?.options?.offloadedImages || 0,
    })
  }
}

