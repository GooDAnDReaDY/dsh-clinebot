import { isTrustedSettingsRequest, getConnection, hasRequestBody, writeJson } from './http.js'
import { connectionAuth, warnConnectionAuthUnavailable } from './connection-auth.js'

export { isTrustedSettingsRequest }

function ownerPeer(peer) {
  return Boolean(peer) && peer.principal?.kind === 'owner'
}

/** Reject non-JSON bodies on writes: a simple cross-origin form cannot produce one (#335). */
function assertJsonWriteBody(req, res) {
  const method = String(req?.method || 'GET').toUpperCase()
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return true
  if (!hasRequestBody(req)) return true
  const raw = req?.headers?.['content-type']
  const type = String(Array.isArray(raw) ? raw[0] : raw || '').toLowerCase()
  if (type.startsWith('application/json')) return true
  writeJson(res, 415, { ok: false, error: 'Content-Type must be application/json' })
  return false
}

export function assertTrustedSettingsRequest(req, res, ctx = null, peer = undefined) {
  // DSH 0.3 WebServer admits the route before dispatch and passes the
  // authenticated identity as the third handler argument. Admission is not
  // idempotent for a Desktop request that already crossed the transport
  // boundary: re-running it evaluates a different request representation and
  // can fail the Host/Origin/source fence (#29). A live owner peer is therefore
  // authoritative, and these routes are owner-only even when other principals
  // are enabled for the rest of the Host.
  if (peer !== undefined) {
    if (!ownerPeer(peer)) {
      writeJson(res, 403, { ok: false, error: 'Forbidden' })
      return false
    }
    return assertJsonWriteBody(req, res)
  }

  // DSH 0.2.x and anonymous/framework-less callers keep the local gate.
  const conn = getConnection(ctx) || req?.connectionService
  let hostAuthAccepted = false
  const admission = connectionAuth(conn, req)
  if (admission.available) {
    if (admission.rejection !== undefined) {
      const status = Number.isInteger(admission.rejection) ? admission.rejection : 403
      writeJson(res, status, {
        ok: false,
        error: status === 401 ? 'Authentication required' : 'Forbidden',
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

  return assertJsonWriteBody(req, res)
}
