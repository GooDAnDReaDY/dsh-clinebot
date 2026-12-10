import {
  findCuratedAlias,
  getOriginalModelContext,
  getOriginalModelMaxTokens,
  getOriginalModelProvider,
  isFreeModelId,
  migrateModelId,
} from './models.js'
import {
  DATED_ALIAS,
  boundedOutputLimit,
  curatedKey,
  getClinePassContext,
  getClinePassMaxTokens,
  smallestPositive,
} from './model-capacity.js'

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
    const dateMatch = slug.match(DATED_ALIAS)
    const dateSuffix = dateMatch ? dateMatch[0].replace(/[\s._-]+/g, '') : ''
    const name = curated?.name
      ? (curated.id !== id && dateSuffix ? `${curated.name} ${dateSuffix}` : curated.name)
      : (catalogDisplayName(catalog) || humanizeSlug(slug))
    const contextLength = smallestPositive([
      catalog?.context_length,
      getClinePassContext(id),
    ]) ?? getOriginalModelContext(id) ?? 200000
    const declaredMax = smallestPositive([
      catalog?.top_provider?.max_completion_tokens,
      getClinePassMaxTokens(id),
    ]) ?? getOriginalModelMaxTokens(id) ?? 8192
    models.push({
      id,
      name,
      description: curated?.description
        || (typeof catalog?.description === 'string' ? catalog.description.slice(0, 240) : '')
        || `Official ClinePass subscription model: ${name}`,
      contextLength,
      maxTokens: boundedOutputLimit(contextLength, declaredMax),
      originalContextLength: getOriginalModelContext(id),
      originalMaxTokens: getOriginalModelMaxTokens(id),
      originalProvider: getOriginalModelProvider(id),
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
