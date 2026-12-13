// Admission helpers for DSH cores 0.2.x and 0.3.x.
//
// 0.2.x exposes `connection.requestRejection(request)` and returns a status
// code, or undefined when the request is admitted. 0.3.0-rc.1 removed that
// method and made the carrier + credential fence public as
// `connection.admit(request)`, which returns `{ rejection }` or the admitted
// peer. Both are synchronous, so trust checks stay synchronous.

let warned = false

export function connectionAuth(conn, request) {
  if (!conn || (typeof conn !== 'object' && typeof conn !== 'function')) {
    return { available: false, mode: 'none', rejection: undefined }
  }
  if (typeof conn.requestRejection === 'function') {
    try {
      return { available: true, mode: 'requestRejection', rejection: conn.requestRejection(request) }
    } catch {
      return { available: true, mode: 'requestRejection', rejection: 403 }
    }
  }
  if (typeof conn.admit === 'function') {
    let admission
    try {
      admission = conn.admit(request)
    } catch {
      return { available: true, mode: 'admit', rejection: 403 }
    }
    const rejection = admission && typeof admission === 'object' && 'rejection' in admission
      ? admission.rejection
      : undefined
    return { available: true, mode: 'admit', rejection }
  }
  return { available: false, mode: 'none', rejection: undefined }
}

export function connectionAuthMode(conn) {
  if (!conn) return 'none'
  if (typeof conn.requestRejection === 'function') return 'requestRejection'
  if (typeof conn.admit === 'function') return 'admit'
  return 'none'
}

export function warnConnectionAuthUnavailable(ctx) {
  if (warned) return
  warned = true
  try {
    ctx?.logger?.warn?.(
      'dsh-clinebot: connection admission API is unavailable (neither requestRejection nor admit); non-loopback settings requests stay fail-closed',
    )
  } catch {
    /* logger unavailable during teardown */
  }
}

export function resetConnectionAuthWarningForTests() {
  warned = false
}
