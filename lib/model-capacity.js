/**
 * ClinePass capacity metadata and output-budget helpers.
 *
 * ClinePass publishes no per-model metadata (`GET /v1/models` answers 404 and
 * `/users/me/plan` returns feature strings), so models missing from the
 * heuristic tables used to fall back to an 8192 output cap and a 200000 context
 * window. This module keeps the curated capacity table and the bounds shared by
 * the static catalogue and the dynamic catalog feed.
 */

/**
 * Per-model ClinePass capacity from the models.dev `cline-pass` provider, the
 * same catalogue this plugin already syncs prices from. Keys are normalized
 * slugs: the id without `cline-pass/`, lowercased, without spaces, dots,
 * dashes, or underscores.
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

export const DATED_ALIAS = /[\s._-]+\d{4,8}$/

/** Normalized catalogue key: lowercase without spaces, dots, dashes, underscores. */
export function curatedKey(value) {
  return String(value || '').toLowerCase().replace(/[\s._-]+/g, '')
}

/**
 * Resolve ClinePass capacity for one model id or plan name. A dated alias
 * ("DeepSeek V4.1 Flash 1017", "glm-5.3-1017") inherits the undated model's
 * capacity; the id may carry or omit the `cline-pass/` prefix.
 * @param {string} nameOrId
 * @returns {{ context: number, maxTokens: number } | undefined}
 */
export function findClinePassCapacity(nameOrId) {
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
export function smallestPositive(values) {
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
export function boundedOutputLimit(contextLength, declared) {
  const window = Number(contextLength)
  if (!Number.isFinite(window) || window <= 0) return smallestPositive([declared]) ?? 8192
  const half = Math.floor(window * 0.5)
  const afterReserve = window - MIN_MESSAGE_BUDGET_TOKENS
  const ceiling = afterReserve > 0 ? Math.min(half, afterReserve) : half
  return Math.max(1024, smallestPositive([declared, ceiling]) ?? ceiling)
}
