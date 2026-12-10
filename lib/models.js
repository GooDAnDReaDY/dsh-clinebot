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
import {
  DATED_ALIAS,
  boundedOutputLimit,
  curatedKey,
  getClinePassContext,
  getClinePassMaxTokens,
} from './model-capacity.js'

export {
  CLINE_PASS_CAPACITY,
  getClinePassContext,
  getClinePassMaxTokens,
} from './model-capacity.js'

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
 * Authentic original model specifications from original creators:
 * Moonshot AI (Kimi): 2,000,000 tokens
 * Alibaba Cloud (Qwen): 1,000,000 tokens
 * MiniMax: 1,000,000 tokens
 * Xiaomi (MiMo): 1,000,000 tokens
 * DeepSeek: 128,000 tokens
 * Zhipu AI (GLM): 128,000 tokens
 */
export function getOriginalModelContext(nameOrId) {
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

export function getOriginalModelProvider(nameOrId) {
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
  const passCtx = getClinePassContext(id)
  const passMax = getClinePassMaxTokens(id)
  // `original*` keeps the vendor specification; the active values are the
  // smaller of the vendor and ClinePass ceilings, and the output reservation
  // is bounded by the active window so DSH compaction always fits.
  const activeCtx = ctx || Math.min(c, passCtx ?? c)
  const declaredMax = maxTokens || Math.min(om, passMax ?? om)
  const activeMax = boundedOutputLimit(activeCtx, declaredMax)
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
      // A dated alias keeps its own wire id but inherits the curated entry's
      // description, modalities and reasoning capabilities.
      const model = found.id === candidateId ? found : migrateModelEntry({
        ...found,
        id: candidateId,
        name,
        description: `Official ClinePass subscription model: ${name}`,
        recommended: false,
        free: isFreeModelId(candidateId) || /\bfree\b/i.test(name),
      })
      if (!seenIds.has(model.id)) {
        seenIds.add(model.id)
        matched.push(model)
      }
    } else {
      // Dynamic fallback for newly introduced models mentioned in plan
      const isVision = /(vision|vl|multimodal|omni|image)/i.test(name)
      const hasReasoning = /(reason|think|r1|pro|flash|max|plus|k3|m3|glm|qwen|mimo)/i.test(name)
      const vendorCtx = getOriginalModelContext(name)
      const vendorMax = getOriginalModelMaxTokens(name)
      const passCtx = getClinePassContext(name) ?? vendorCtx
      const declaredMax = getClinePassMaxTokens(name) ?? vendorMax
      const activeMax = boundedOutputLimit(passCtx, declaredMax)
      const origProv = getOriginalModelProvider(name)
      const dynamicModel = migrateModelEntry({
        id: candidateId,
        name,
        description: `Official ClinePass subscription model: ${name}`,
        clineContextLength: passCtx,
        defaultContextLength: passCtx,
        originalContextLength: vendorCtx,
        originalMaxTokens: vendorMax,
        originalProvider: origProv,
        contextLength: passCtx,
        maxTokens: activeMax,
        defaultMaxTokens: activeMax,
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
export function findCuratedAlias(model) {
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
        // The plan/catalog entry is authoritative for the effective ClinePass
        // capacity; the curated entry supplies name, description and fallback
        // capabilities when the dynamic entry is sparse.
        const activeCtx = dm.contextLength || curated.contextLength
        const activeMax = dm.maxTokens || curated.maxTokens
        return applyOverride({
          ...curated,
          ...dm,
          description: dm.description || curated.description,
          contextLength: activeCtx,
          maxTokens: activeMax,
          clineContextLength: activeCtx,
          defaultContextLength: activeCtx,
          originalContextLength: dm.originalContextLength || curated.originalContextLength || getOriginalModelContext(curated.id),
          originalMaxTokens: dm.originalMaxTokens || curated.originalMaxTokens || getOriginalModelMaxTokens(curated.id),
          originalProvider: curated.originalProvider || getOriginalModelProvider(curated.id),
          defaultMaxTokens: activeMax,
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
