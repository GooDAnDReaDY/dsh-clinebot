/**
 * Curated and extensible models catalog for ClineBot / ClinePass.
 *
 * Notice: GET /v1/models returns 404 on api.cline.bot, so DSH cannot rely on
 * dynamic OpenAI model discovery. Furthermore, ClinePass upstream proxy enforces
 * a uniform 200,000 token context window cap across subscription completion routes,
 * and /users/me/plan returns only feature strings without per-model context specs.
 * This catalogue provides the official ClinePass models (200k gateway capacity) plus
 * support for user-defined custom models with arbitrary context length and authentic
 * original model creator specifications (Moonshot 2M, Qwen 1M, MiniMax 1M, MiMo 1M, etc.).
 */

import { normalizeInput, normalizeModelParams } from './model-params.js'

export const PROVIDER_ID = 'clinebot'

export const OBSOLETE_MODEL_ID_MAP = Object.freeze({
  'cline-pass/deepseek-v4-flash': 'cline-pass/deepseek-v4.1-flash',
  'cline-pass/deepseek-v41-flash': 'cline-pass/deepseek-v4.1-flash',
  'cline-pass/qwen38-max': 'cline-pass/qwen3.8-max',
  'cline-pass/glm-53': 'cline-pass/glm-5.3',
  'cline-pass/glm-53-flash': 'cline-pass/glm-5.3-flash',
  'cline-pass/muse-spark-13-contributor': 'cline-pass/muse-spark-1.3-contributor',
})

export function migrateModelId(id) {
  if (typeof id !== 'string') return id
  return OBSOLETE_MODEL_ID_MAP[id] || id
}

export function isFreeModelId(id) {
  return /(?:^|[:/_-])free(?:$|[:/_-])/i.test(String(id || ''))
}

export function migrateModelEntry(model) {
  if (!model || typeof model !== 'object') return model
  const canonicalId = migrateModelId(model.id)
  if (canonicalId === model.id) return model
  return {
    ...model,
    id: canonicalId,
  }
}
export const PROVIDER_DISPLAY_NAME = 'ClineBot (ClinePass)'
export const DEFAULT_MODEL_ID = 'cline-pass/deepseek-v4.1-flash'

/**
 * Per-model ClinePass capacity from the models.dev `cline-pass` provider, the
 * same catalogue this plugin already syncs prices from. ClinePass publishes no
 * metadata of its own: `GET /v1/models` answers 404 and `/users/me/plan`
 * returns feature strings, so a model missing from the heuristic tables below
 * used to fall back to an 8192 output cap and a 200000 context window. That cut
 * replies off at 8192 tokens and, once the output cap became real, made DSH's
 * model-switch compaction reject the route with MODEL_SWITCH_COMPACTION_FAILED.
 * Keys are normalized slugs: the id without `cline-pass/`, lowercased, without
 * spaces, dots, dashes, or underscores.
 */
export const CLINE_PASS_CAPACITY = Object.freeze({
  deepseekv41flash: { context: 1000000, maxTokens: 384000 },
  deepseekv4flash: { context: 1000000, maxTokens: 384000 },
  deepseekv4pro: { context: 1000000, maxTokens: 384000 },
  qwen38max: { context: 1000000, maxTokens: 131072 },
  qwen37plus: { context: 1000000, maxTokens: 131072 },
  qwen37max: { context: 1000000, maxTokens: 131072 },
  glm53: { context: 1000000, maxTokens: 131072 },
  glm53flash: { context: 1000000, maxTokens: 131072 },
  glm52: { context: 1000000, maxTokens: 131072 },
  mimov26flash: { context: 1048576, maxTokens: 131072 },
  mimov26pro: { context: 1048576, maxTokens: 131072 },
  kimik31pro: { context: 1048576, maxTokens: 943718 },
  kimik3: { context: 1048576, maxTokens: 1048576 },
  kimik27code: { context: 262144, maxTokens: 262144 },
  kimik26: { context: 262144, maxTokens: 262144 },
  minimaxm31flash: { context: 1048576, maxTokens: 524288 },
  minimaxm3: { context: 1048576, maxTokens: 524288 },
  musespark13contributor: { context: 1048576, maxTokens: 131072 },
})

const DATED_ALIAS = /[\s._-]+\d{4,8}$/

/** Normalized catalogue key: lowercase without spaces, dots, dashes, underscores. */
function curatedKey(value) {
  return String(value || '').toLowerCase().replace(/[\s._-]+/g, '')
}

/**
 * Resolve ClinePass capacity for one model id or plan name. A dated alias
 * ("DeepSeek V4.1 Flash 1017", "glm-5.3-1017") inherits the undated model's
 * capacity; the id may carry or omit the `cline-pass/` prefix.
 * @param {string} nameOrId
 * @returns {{ context: number, maxTokens: number } | undefined}
 */
function findClinePassCapacity(nameOrId) {
  const raw = String(nameOrId || '').trim().toLowerCase().replace(/^cline-pass\//, '')
  if (!raw) return undefined
  const direct = CLINE_PASS_CAPACITY[curatedKey(raw)]
  if (direct) return direct
  return CLINE_PASS_CAPACITY[curatedKey(raw.replace(DATED_ALIAS, ''))]
}

/**
 * @param {string} nameOrId
 * @returns {number | undefined} declared output limit in tokens.
 */
export function getClinePassMaxTokens(nameOrId) {
  return findClinePassCapacity(nameOrId)?.maxTokens
}

/**
 * @param {string} nameOrId
 * @returns {number | undefined} declared context window in tokens.
 */
export function getClinePassContext(nameOrId) {
  return findClinePassCapacity(nameOrId)?.context
}

/**
 * DSH's compaction reserves `headroomTokens` (65536 by default) of the window
 * plus a retained verbatim tail, so an output reservation that leaves less than
 * this message budget makes a model switch fail.
 */
const MIN_MESSAGE_BUDGET_TOKENS = 100000

/** Smallest finite positive number among the candidates, or undefined. */
function smallestPositive(values) {
  let smallest
  for (const value of values) {
    const parsed = Number(value)
    if (!Number.isFinite(parsed) || parsed <= 0) continue
    if (smallest === undefined || parsed < smallest) smallest = parsed
  }
  return smallest
}

/**
 * Bound one output limit by the window it shares with the conversation. The
 * declared limit is the model's ceiling; a reservation above half the window,
 * or one leaving under {@link MIN_MESSAGE_BUDGET_TOKENS} for messages, is
 * unusable even when the provider would accept it.
 * @param {number} contextLength
 * @param {number} declared
 * @returns {number} a positive output limit that fits the window.
 */
function boundedOutputLimit(contextLength, declared) {
  const window = Number(contextLength)
  if (!Number.isFinite(window) || window <= 0) return smallestPositive([declared]) ?? 8192
  const half = Math.floor(window * 0.5)
  const afterReserve = window - MIN_MESSAGE_BUDGET_TOKENS
  const ceiling = afterReserve > 0 ? Math.min(half, afterReserve) : half
  return Math.max(1024, smallestPositive([declared, ceiling]) ?? ceiling)
}

/**
 * Authentic original model specifications from original creators:
 * Moonshot AI (Kimi): 2,000,000 tokens
 * Alibaba Cloud (Qwen): 1,000,000 tokens
 * MiniMax: 1,000,000 tokens
 * Xiaomi (MiMo): 1,000,000 tokens
 * DeepSeek: 128,000 tokens
 * Zhipu AI (GLM): 128,000 tokens
 */
export function getOriginalModelContext(nameOrId) {
  const known = getClinePassContext(nameOrId)
  if (known) return known
  const norm = String(nameOrId || '').toLowerCase()
  if (norm.includes('kimi')) return 2000000
  if (norm.includes('qwen')) return 1000000
  if (norm.includes('minimax')) return 1000000
  if (norm.includes('mimo')) return 1000000
  if (norm.includes('glm-5.3') || norm.includes('glm-53')) return 1000000
  if (norm.includes('deepseek-v4') || norm.includes('deepseek-v4.1') || norm.includes('deepseek-v41')) return 1000000
  if (norm.includes('deepseek')) return 128000
  if (norm.includes('glm')) return 128000
  return 200000
}

export function getOriginalModelMaxTokens(nameOrId) {
  const known = getClinePassMaxTokens(nameOrId)
  if (known) return known
  const norm = String(nameOrId || '').toLowerCase()
  if (norm.includes('deepseek-v4') || norm.includes('deepseek-v4.1') || norm.includes('deepseek-v41')) return 384000
  if (norm.includes('qwen')) return 131072
  if (norm.includes('glm')) return 128000
  if (norm.includes('minimax')) return 128000
  if (norm.includes('kimi')) return 65536
  if (norm.includes('deepseek')) return 16384
  if (norm.includes('mimo')) return 16384
  return 16384
}

function getOriginalModelProvider(nameOrId) {
  const norm = String(nameOrId || '').toLowerCase()
  if (norm.includes('kimi')) return 'Moonshot AI'
  if (norm.includes('qwen')) return 'Alibaba Cloud'
  if (norm.includes('minimax')) return 'MiniMax'
  if (norm.includes('mimo')) return 'Xiaomi'
  if (norm.includes('deepseek')) return 'DeepSeek'
  if (norm.includes('glm')) return 'Zhipu AI'
  return 'Original Vendor'
}

function createCuratedModel({
  id, name, description,
  ctx, maxTokens,
  origCtx, origMax, origProv,
  input = ['text'], category = 'general',
  recommended = false, reasoningEfforts,
}) {
  const c = origCtx || getOriginalModelContext(id)
  const p = origProv || getOriginalModelProvider(id)
  const om = origMax || getOriginalModelMaxTokens(id)
  const activeCtx = ctx || c
  const activeMax = boundedOutputLimit(activeCtx, maxTokens || om)
  return {
    id, name, description,
    clineContextLength: activeCtx, defaultContextLength: activeCtx, contextLength: activeCtx,
    originalContextLength: c, originalProvider: p, originalMaxTokens: om,
    maxTokens: activeMax, defaultMaxTokens: activeMax,
    input, category, recommended, isCustom: false,
    ...(reasoningEfforts ? { reasoningEfforts } : {}),
  }
}

export const CLINE_MODELS = Object.freeze([
  createCuratedModel({
    id: 'cline-pass/deepseek-v4.1-flash',
    name: 'DeepSeek V4.1 Flash',
    description: 'High-speed reasoning & code completion model optimized for agentic loops.', input: ['text', 'image'], category: 'coding', recommended: true,
    reasoningEfforts: ['low', 'medium', 'high'],
  }),
  createCuratedModel({
    id: 'cline-pass/deepseek-v4-pro',
    name: 'DeepSeek V4 Pro',
    description: 'Flagship reasoning and multi-turn architectural coding model.', input: ['text', 'image'], category: 'coding', recommended: true,
    reasoningEfforts: ['low', 'medium', 'high', 'max'],
  }),
  createCuratedModel({
    id: 'cline-pass/glm-5.2',
    name: 'GLM 5.2',
    description: 'Bilingual general & coding model with strong instruction following.', input: ['text'], category: 'general', recommended: false,
    reasoningEfforts: ['low', 'medium', 'high'],
  }),
  createCuratedModel({
    id: 'cline-pass/kimi-k3',
    name: 'Kimi K3',
    description: 'Long-context reasoning & document synthesis model by Moonshot AI.', input: ['text'], category: 'reasoning', recommended: true,
    reasoningEfforts: ['low', 'medium', 'high', 'max'],
  }),
  createCuratedModel({
    id: 'cline-pass/kimi-k2.7-code',
    name: 'Kimi K2.7 Code',
    description: 'Specialized coding model with agentic tool calling support.', input: ['text'], category: 'coding', recommended: false,
  }),
  createCuratedModel({
    id: 'cline-pass/kimi-k2.6',
    name: 'Kimi K2.6',
    description: 'Balanced long-context conversational model.', input: ['text'], category: 'general', recommended: false,
  }),
  createCuratedModel({
    id: 'cline-pass/qwen3.7-max',
    name: 'Qwen 3.7 Max',
    description: 'Large-scale multimodal foundation model from Alibaba Cloud with reasoning support.', input: ['text', 'image'], category: 'multimodal', recommended: true,
    reasoningEfforts: ['low', 'medium', 'high', 'max'],
  }),
  createCuratedModel({
    id: 'cline-pass/qwen3.7-plus',
    name: 'Qwen 3.7 Plus',
    description: 'Fast, capable multimodal model with strong multilingual skills and reasoning.', input: ['text', 'image'], category: 'multimodal', recommended: false,
    reasoningEfforts: ['low', 'medium', 'high', 'max'],
  }),
  createCuratedModel({
    id: 'cline-pass/minimax-m3',
    name: 'MiniMax M3',
    description: 'High throughput reasoning and synthesis model.', input: ['text'], category: 'reasoning', recommended: false,
    reasoningEfforts: ['low', 'medium', 'high'],
  }),
  createCuratedModel({
    id: 'cline-pass/mimo-v2.5',
    name: 'MiMo V2.5',
    description: 'Xiaomi MiMo efficient instruction model with reasoning and multimodal support.', input: ['text', 'image'], category: 'general', recommended: false,
    reasoningEfforts: ['low', 'medium', 'high', 'max'],
  }),
  createCuratedModel({
    id: 'cline-pass/mimo-v2.5-pro',
    name: 'MiMo V2.5 Pro',
    description: 'Xiaomi MiMo advanced agentic reasoning model with multimodal support.', input: ['text', 'image'], category: 'coding', recommended: false,
    reasoningEfforts: ['low', 'medium', 'high', 'max'],
  }),
])

/**
 * Parse human-readable included models string from ClinePass plan features.
 * Example: "Includes Kimi K3, GLM 5.2, Kimi K2.6, Kimi K2.7 Code, Mimo v2.5, Mimo v2.5 Pro, Minimax M3, Qwen3.7 Plus, Qwen3.7 Max, DeepSeek V4 Pro, and DeepSeek V4 Flash"
 */
export function parsePlanIncludedModels(includedInput) {
  if (!includedInput) return []
  let includedText = ''
  if (Array.isArray(includedInput)) {
    const foundStr = includedInput.find((item) => typeof item === 'string' && /includes\s+/i.test(item))
    if (foundStr) {
      includedText = foundStr
    } else {
      includedText = includedInput.filter((x) => typeof x === 'string').join(', ')
    }
  } else if (typeof includedInput === 'string') {
    includedText = includedInput
  } else {
    return []
  }
  const clean = includedText
    .replace(/^includes\s+/i, '')
    .replace(/\band\b/gi, ',')
    .replace(/[.;]+$/g, '')
    .trim()

  const parts = clean
    .split(',')
    .map((p) => p.trim().replace(/[.;]+$/g, '').trim())
    .filter(Boolean)

  const matched = []
  const seenIds = new Set()
  for (const name of parts) {
    const idPart = name
      .toLowerCase()
      .trim()
      .replace(/^cline-pass\//, '')
      .replace(/qwen\s+([0-9])/i, 'qwen$1')
      .replace(/glm\s+([0-9])/i, 'glm-$1')
      .replace(/[\s_]+/g, '-')
      .replace(/-+/g, '-')
    const candidateId = migrateModelId(`cline-pass/${idPart}`)
    // A dated alias ("DeepSeek V4.1 Flash 1017") inherits its curated entry, so
    // capability metadata such as vision input survives the date suffix.
    const found = findCuratedAlias({ id: candidateId, name })
    if (found) {
      if (!seenIds.has(found.id)) {
        seenIds.add(found.id)
        matched.push(found)
      }
    } else {
      // Dynamic fallback for newly introduced models mentioned in plan
      const isVision = /(vision|vl|multimodal|omni|image)/i.test(name)
      const hasReasoning = /(reason|think|r1|pro|flash|max|plus|k3|m3|glm|qwen|mimo)/i.test(name)
      const origCtx = getOriginalModelContext(name)
      const origMax = boundedOutputLimit(origCtx, getOriginalModelMaxTokens(name))
      const origProv = getOriginalModelProvider(name)
      const dynamicModel = migrateModelEntry({
        id: candidateId,
        name,
        description: `Official ClinePass subscription model: ${name}`,
        clineContextLength: origCtx,
        defaultContextLength: origCtx,
        originalContextLength: origCtx,
        originalMaxTokens: origMax,
        originalProvider: origProv,
        contextLength: origCtx,
        maxTokens: origMax,
        defaultMaxTokens: origMax,
        input: isVision ? ['text', 'image'] : ['text'],
        category: hasReasoning ? 'reasoning' : (isVision ? 'multimodal' : 'general'),
        recommended: false,
        isCustom: false,
        free: isFreeModelId(candidateId) || /\bfree\b/i.test(name),
        ...(hasReasoning ? { reasoningEfforts: ['low', 'medium', 'high', 'max'] } : {}),
      })
      if (!seenIds.has(dynamicModel.id)) {
        seenIds.add(dynamicModel.id)
        matched.push(dynamicModel)
      }
    }
  }

  return matched
}

/* Add dated catalog variants that belong to models included in the active plan. */
export function mergePlanModelVariants(planModels, catalogModels = []) {
  const normalized = (Array.isArray(planModels) ? planModels : []).map(migrateModelEntry)
  const seen = new Set(normalized.map((model) => model?.id).filter(Boolean))
  const merged = [...normalized]

  for (const entry of Array.isArray(catalogModels) ? catalogModels : []) {
    const rawId = typeof entry === 'string' ? entry : entry?.id
    if (typeof rawId !== 'string' || rawId.startsWith('~') || rawId.startsWith('@preset/') || rawId.includes(':batch')) continue
    const slug = rawId.split('/').pop()
    const dateMatch = slug?.match(/-(\d{4})$/)
    if (!dateMatch) continue

    const candidateId = migrateModelId(`cline-pass/${slug}`)
    if (seen.has(candidateId)) continue

    const base = normalized.find((model) => model.id && candidateId.startsWith(`${model.id}-`))
    if (!base) continue

    merged.push({
      ...base,
      id: candidateId,
      name: `${base.name} ${dateMatch[1]}`,
      description: `Official ClinePass dated variant of ${base.name}.`,
      recommended: false,
      free: Boolean(base.free) || isFreeModelId(candidateId),
    })
    seen.add(candidateId)
  }

  return merged
}

/**
 * Resolve the curated catalogue entry for one model id or plan name, ignoring a
 * dated alias suffix ("DeepSeek V4.1 Flash 1017" -> "DeepSeek V4.1 Flash").
 * ClinePass advertises dated aliases in plan features while CLINE_MODELS keeps
 * the undated name; without this match the model is registered as text-only and
 * loses vision input.
 * @param {{ id?: string, name?: string }} model
 * @returns {Record<string, unknown> | null}
 */
function findCuratedAlias(model) {
  const id = String(model?.id || '')
  const name = String(model?.name || '')
  const bareId = id.replace(/^cline-pass\//, '')
  const keys = new Set([
    curatedKey(bareId),
    curatedKey(name),
    curatedKey(name.replace(DATED_ALIAS, '')),
    curatedKey(bareId.replace(DATED_ALIAS, '')),
  ])
  keys.delete('')
  return CLINE_MODELS.find((cm) => cm.id === id
    || keys.has(curatedKey(cm.id.replace(/^cline-pass\//, '')))
    || keys.has(curatedKey(cm.name))) || null
}

/** Drop the "Vendor: " prefix the catalog puts in front of model names. */
function catalogDisplayName(catalog) {
  const raw = typeof catalog?.name === 'string' ? catalog.name.trim() : ''
  return raw ? raw.replace(/^[^:]{1,40}:\s*/, '').trim() : ''
}

/** Capitalize a bare slug into a display name: "kimi-k3.1-pro" -> "Kimi K3.1 Pro". */
function humanizeSlug(slug) {
  return String(slug || '')
    .split(/[-_]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ')
}

/**
 * Build subscription model entries from the Cline catalog feed.
 *
 * `GET /ai/cline/recommended-models` names the models the active plan serves,
 * while `GET /ai/cline/models` describes the upstream models behind them:
 * `context_length`, `top_provider.max_completion_tokens`,
 * `architecture.input_modalities`, and `supported_parameters`. The feed and the
 * catalog use different id prefixes (`cline-pass/glm-5.3` against
 * `z-ai/glm-5.3`), so entries join on the last id segment. A missing catalog
 * entry falls back to `CLINE_PASS_CAPACITY`; when both speak, the smaller output
 * limit wins because the subscription may enforce less than the upstream model
 * allows.
 *
 * @param {string[]} subscriptionIds - `cline-pass/...` ids from the plan feed.
 * @param {Array<Record<string, unknown>>} [catalogModels] - raw `/ai/cline/models` entries.
 * @returns {Array<Record<string, unknown>>} entries shaped like `dynamicModels`.
 */
export function buildSubscriptionModels(subscriptionIds, catalogModels = []) {
  const bySlug = new Map()
  for (const raw of Array.isArray(catalogModels) ? catalogModels : []) {
    const id = typeof raw?.id === 'string' ? raw.id : ''
    const slug = id.split('/').pop()
    if (!slug) continue
    const key = curatedKey(slug)
    if (!bySlug.has(key)) bySlug.set(key, raw)
  }

  const models = []
  const seen = new Set()
  for (const rawId of Array.isArray(subscriptionIds) ? subscriptionIds : []) {
    const id = migrateModelId(String(rawId || '').trim())
    if (!id.startsWith('cline-pass/') || seen.has(id)) continue
    seen.add(id)
    const slug = id.slice('cline-pass/'.length)
    const catalog = bySlug.get(curatedKey(slug)) ?? null
    const curated = findCuratedAlias({ id, name: catalogDisplayName(catalog) || slug })
    const modalities = Array.isArray(catalog?.architecture?.input_modalities)
      ? catalog.architecture.input_modalities
      : String(catalog?.architecture?.modality || '').split('->')[0].split('+')
    const supportsVision = modalities.some((modality) => /image|vision|video/i.test(String(modality)))
    const supportedParameters = Array.isArray(catalog?.supported_parameters) ? catalog.supported_parameters : []
    const supportsReasoning = supportedParameters.some((parameter) => /reason|thinking/i.test(String(parameter)))
    const name = curated?.name || catalogDisplayName(catalog) || humanizeSlug(slug)
    const contextLength = smallestPositive([
      catalog?.context_length,
      getClinePassContext(id),
    ]) ?? 200000
    models.push({
      id,
      name,
      description: curated?.description
        || (typeof catalog?.description === 'string' ? catalog.description.slice(0, 240) : '')
        || `Official ClinePass subscription model: ${name}`,
      contextLength,
      maxTokens: boundedOutputLimit(contextLength, smallestPositive([
        catalog?.top_provider?.max_completion_tokens,
        getClinePassMaxTokens(id),
      ])),
      input: supportsVision ? ['text', 'image'] : (curated?.input ?? ['text']),
      category: curated?.category
        ?? (supportsReasoning ? 'reasoning' : (supportsVision ? 'multimodal' : 'general')),
      isCustom: false,
      free: isFreeModelId(id) || /\bfree\b/i.test(slug),
      ...curated?.reasoningEfforts
        ? { reasoningEfforts: curated.reasoningEfforts }
        : (supportsReasoning ? { reasoningEfforts: ['low', 'medium', 'high', 'max'] } : {}),
    })
  }
  return models
}

/**
 * Get all models:
 * 1. When plan is synchronized (dynamicModels is a non-empty array):
 *    Registers strictly the models included in the active plan, enriching them
 *    with curated capabilities, reasoning efforts, and descriptions from CLINE_MODELS.
 * 2. When plan is unsynced (dynamicModels is empty):
 *    Falls back to the full curated CLINE_MODELS catalog marked with unverified: true.
 *
 * Applies user-defined modelContextOverrides (custom contextLength and maxTokens).
 */
export function getAllModels(dynamicModels = [], modelContextOverrides = [], customModels = [], options = {}) {
  const normalizedDynamic = (Array.isArray(dynamicModels) ? dynamicModels : []).map(migrateModelEntry)
  const overridesMap = new Map()
  if (Array.isArray(modelContextOverrides)) {
    for (const ov of modelContextOverrides) {
      if (ov && ov.modelId) {
        overridesMap.set(ov.modelId, ov)
        const canonicalId = migrateModelId(ov.modelId)
        if (canonicalId !== ov.modelId) {
          overridesMap.set(canonicalId, { ...ov, modelId: canonicalId })
        }
      }
    }
  }

  const wildcardOv = overridesMap.get('*')
  function applyOverride(m) {
    const defaultCtx = m.clineContextLength || m.defaultContextLength || m.contextLength || 200000
    const defaultMax = m.defaultMaxTokens || m.maxTokens || 8192
    const origCtx = m.originalContextLength || getOriginalModelContext(m.id)
    const origMax = m.originalMaxTokens || getOriginalModelMaxTokens(m.id)
    const origProv = m.originalProvider || getOriginalModelProvider(m.id)
    const ov = overridesMap.get(m.id) || wildcardOv
    const params = normalizeModelParams(ov || {})
    const activeCtx = ov && typeof ov.contextLength === 'number' && ov.contextLength > 0
      ? ov.contextLength
      : defaultCtx
    const activeMaxTokens = ov && typeof ov.maxTokens === 'number' && ov.maxTokens > 0
      ? ov.maxTokens
      : defaultMax
    const isContextOverridden = activeCtx !== defaultCtx || activeMaxTokens !== defaultMax
    const isParamsOverridden = Boolean(
      params.input || params.temperature !== undefined || params.topP !== undefined || params.stop,
    )
    return {
      ...m,
      input: params.input || m.input || ['text'],
      ...(params.temperature !== undefined ? { temperature: params.temperature } : {}),
      ...(params.topP !== undefined ? { topP: params.topP } : {}),
      ...(params.stop ? { stop: params.stop } : {}),
      contextLength: activeCtx,
      maxTokens: activeMaxTokens,
      defaultContextLength: defaultCtx,
      clineContextLength: defaultCtx,
      defaultMaxTokens: defaultMax,
      originalContextLength: origCtx,
      originalMaxTokens: origMax,
      originalProvider: origProv,
      free: Boolean(m.free) || isFreeModelId(m.id),
      isContextOverridden,
      isParamsOverridden,
      isModelOverridden: isContextOverridden || isParamsOverridden,
    }
  }

  const dynamicIdSet = new Set(normalizedDynamic.map((m) => m.id))
  let baseModels = []
  if (normalizedDynamic.length > 0) {
    baseModels = normalizedDynamic.map((dm) => {
      const curated = findCuratedAlias(dm)
      if (curated) {
        return applyOverride({
          ...curated,
          ...dm,
          description: dm.description || curated.description,
          contextLength: dm.contextLength || curated.contextLength,
          maxTokens: dm.maxTokens || curated.maxTokens,
          clineContextLength: curated.clineContextLength || curated.contextLength,
          defaultContextLength: curated.defaultContextLength || curated.contextLength,
          originalContextLength: curated.originalContextLength || getOriginalModelContext(curated.id),
          originalMaxTokens: curated.originalMaxTokens || getOriginalModelMaxTokens(curated.id),
          originalProvider: curated.originalProvider || getOriginalModelProvider(curated.id),
          defaultMaxTokens: curated.defaultMaxTokens || curated.maxTokens || getOriginalModelMaxTokens(curated.id),
          input: normalizeInput(dm.input) || curated.input,
          category: dm.category || curated.category,
          reasoningEfforts: dm.reasoningEfforts !== undefined ? dm.reasoningEfforts : curated.reasoningEfforts,
          inPlan: true,
          unverified: false,
        })
      }
      const dynOrigCtx = getOriginalModelContext(dm.id)
      const dynOrigMax = getOriginalModelMaxTokens(dm.id)
      return applyOverride({
        ...dm,
        clineContextLength: dm.contextLength || dynOrigCtx,
        defaultContextLength: dm.contextLength || dynOrigCtx,
        originalContextLength: dm.originalContextLength || dynOrigCtx,
        originalMaxTokens: dm.originalMaxTokens || dynOrigMax,
        originalProvider: dm.originalProvider || getOriginalModelProvider(dm.id),
        defaultMaxTokens: dm.maxTokens || dynOrigMax,
        contextLength: dm.contextLength || dynOrigCtx,
        maxTokens: dm.maxTokens || dynOrigMax,
        input: normalizeInput(dm.input) || ['text'],
        inPlan: true,
        unverified: false,
      })
    })

    if (options && options.includeOutOfPlan) {
      const baseModelIds = new Set(baseModels.map((m) => m.id))
      for (const cm of CLINE_MODELS) {
        if (!baseModelIds.has(cm.id) && !dynamicIdSet.has(cm.id)) {
          baseModels.push(applyOverride({ ...cm, inPlan: false, unverified: false }))
        }
      }
    }
  } else {
    baseModels = CLINE_MODELS.map((m) => applyOverride({ ...m, inPlan: true, unverified: true }))
  }

  if (Array.isArray(customModels) && customModels.length > 0) {
    const existingIds = new Set(baseModels.map((m) => m.id))
    for (const cm of customModels) {
      if (cm && cm.id && !existingIds.has(cm.id)) {
        const fullCustom = {
          id: cm.id,
          name: cm.name || cm.id,
          description: cm.description || `Custom model ${cm.name || cm.id}`,
          contextLength: cm.contextLength || 128000,
          maxTokens: cm.maxTokens || 8192,
          input: normalizeInput(cm.input) || ['text'],
          category: cm.category || 'general',
          isCustom: true,
          inPlan: true,
          reasoningEfforts: cm.reasoningEfforts !== undefined ? cm.reasoningEfforts : (cm.isReasoning ? ['low', 'medium', 'high', 'max'] : undefined),
          unverified: false,
        }
        baseModels.push(applyOverride(fullCustom))
        existingIds.add(cm.id)
      }
    }
  }

  return baseModels
}

export function findModel(id, dynamicModels = [], modelContextOverrides = [], customModels = []) {
  const all = getAllModels(dynamicModels, modelContextOverrides, customModels)
  const found = all.find((m) => m.id === id)
  if (found) return found
  return CLINE_MODELS.find((m) => m.id === id) || null
}

export function isSupportedModel(id, dynamicModels = [], modelContextOverrides = [], customModels = []) {
  return findModel(id, dynamicModels, modelContextOverrides, customModels) !== null
}

/**
 * Filter out models explicitly disabled by user.
 * Any newly introduced model (not in disabledModelIds) is active by default.
 */
export function getActiveModelIds(allModels = [], disabledModelIds = []) {
  const disabledSet = new Set(Array.isArray(disabledModelIds) ? disabledModelIds : [])
  return (Array.isArray(allModels) ? allModels : [])
    .map((m) => (typeof m === 'string' ? m : m?.id))
    .filter((id) => Boolean(id && !disabledSet.has(id)))
}

/**
 * Format context length cleanly (e.g. 2000000 -> '2M', 1000000 -> '1M', 200000 -> '200K', 128000 -> '128K').
 */
export function formatModelContext(contextLength) {
  const num = Number(contextLength) || 200000
  if (num >= 1000000) {
    const m = num / 1000000
    return `${m % 1 === 0 ? m : m.toFixed(1)}M`
  }
  if (num >= 1000) {
    const k = num / 1000
    return `${k % 1 === 0 ? k : k.toFixed(1)}K`
  }
  return String(num)
}

/**
 * Format model description with compact tags for DSH model picker.
 */
export function formatModelDescription(model) {
  const parts = []
  if (Boolean(model.free) || isFreeModelId(model.id)) parts.push('FREE')
  const ctx = formatModelContext(model.contextLength || model.contextWindow)
  if (ctx) parts.push(ctx)
  if (model.input?.includes('image') || model.input?.includes('vision')) {
    parts.push('Vision')
  }
  if (model.category && model.category !== 'general') {
    const cat = model.category.charAt(0).toUpperCase() + model.category.slice(1)
    parts.push(cat)
  }
  const prefix = parts.length > 0 ? `[${parts.join(' · ')}] ` : ''
  const baseDesc = model.description || model.name || model.id
  return `${prefix}${baseDesc}`
}

/**
 * Check if a model supports vision input.
 */
export function isVisionModel(id, dynamicModels = [], modelContextOverrides = [], customModels = []) {
  const m = findModel(id, dynamicModels, modelContextOverrides, customModels)
  if (!m) return false
  return Boolean(m.input?.includes('image') || m.input?.includes('vision'))
}

export { saveModelsDiskCache, loadModelsDiskCache } from './models-cache.js'

/* Compare authoritative model count, IDs and metadata. */
export function isCatalogDifferent(currentList = [], authoritativeList = []) {
  if (!Array.isArray(currentList) || !Array.isArray(authoritativeList)) return true
  if (currentList.length !== authoritativeList.length) return true
  const currentMap = new Map(currentList.map((m) => [m.id, m]))
  for (const auth of authoritativeList) {
    const cur = currentMap.get(auth.id)
    if (!cur) return true
    if (
      cur.name !== auth.name ||
      cur.contextLength !== auth.contextLength ||
      cur.maxTokens !== auth.maxTokens ||
      cur.category !== auth.category ||
      cur.description !== auth.description ||
      Boolean(cur.free) !== Boolean(auth.free) ||
      JSON.stringify(cur.input || []) !== JSON.stringify(auth.input || []) ||
      JSON.stringify(cur.reasoningEfforts || []) !== JSON.stringify(auth.reasoningEfforts || [])
    ) {
      return true
    }
  }
  return false
}
