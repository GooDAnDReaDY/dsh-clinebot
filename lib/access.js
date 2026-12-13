import { isTrustedSettingsRequest, getConnection, hasRequestBody, writeJson } from './http.js'
import { connectionAuth, warnConnectionAuthUnavailable } from './connection-auth.js'

export { isTrustedSettingsRequest }

export function assertTrustedSettingsRequest(req, res, ctx = null) {
  const conn = getConnection(ctx) || req?.connectionService
  let hostAuthAccepted = false
  const admission = connectionAuth(conn, req)
  if (admission.available) {
    if (admission.rejection !== undefined) {
      writeJson(res, admission.rejection, {
        ok: false,
        error: admission.rejection === 401 ? 'Authentication required' : 'Forbidden',
      })
      return false
    }
    hostAuthAccepted = true
  } else {
    warnConnectionAuthUnavailable(ctx)
  }

  if (!isTrustedSettingsRequest(req, ctx, { skipConnectionAuth: hostAuthAccepted })) {
    writeJson(res, 403, { ok: false, error: 'Forbidden' })
    return false
  }

  // A loopback-only caller is not enough for state changes unless the host
  // authentication service explicitly admitted the request. DSH Desktop
  // authenticates with its session cookie and strips Origin/Referer while
  // forwarding to the local host; requiring those headers breaks Desktop.
  const method = String(req?.method || 'GET').toUpperCase()
  if (!hostAuthAccepted && method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS') {
    const origin = req?.headers?.origin || req?.headers?.referer
    if (typeof origin !== 'string' || origin.length === 0) {
      writeJson(res, 403, { ok: false, error: 'Forbidden' })
      return false
    }
  }

  // A browser can send a "simple" cross-origin POST without a preflight, but it
  // can only use text/plain, form-urlencoded or multipart bodies. Requiring JSON
  // on body-bearing writes removes that delivery path entirely (#335).
  if (method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS' && hasRequestBody(req)) {
    const raw = req?.headers?.['content-type']
    const type = String(Array.isArray(raw) ? raw[0] : raw || '').toLowerCase()
    if (!type.startsWith('application/json')) {
      writeJson(res, 415, { ok: false, error: 'Content-Type must be application/json' })
      return false
    }
  }
  return true
}
