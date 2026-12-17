/** Minimal per-client throttle for the expensive routes (#337). */
const lastHit = new Map()
const MAX_BUCKETS = 512

export function allowOnce(key, minIntervalMs, request, identity = '') {
  const client = String(identity || request?.socket?.remoteAddress || 'unknown')
  const bucket = `${key}::${client}`
  const now = Date.now()
  const previous = lastHit.get(bucket) || 0
  if (now - previous < minIntervalMs) return false
  lastHit.set(bucket, now)
  if (lastHit.size > MAX_BUCKETS) {
    const oldest = lastHit.keys().next().value
    if (oldest !== undefined) lastHit.delete(oldest)
  }
  return true
}
