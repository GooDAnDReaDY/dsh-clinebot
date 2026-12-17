import { isIP } from 'node:net'
import { connectionAuth, warnConnectionAuthUnavailable } from './connection-auth.js'

export function writeJson(res, code, body) {
  try {
    res.writeHead(code, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    })
    res.end(JSON.stringify(body))
  } catch {
    /* socket already closed */
  }
}

export async function readBody(req, maxBytes = 256 * 1024) {
  if (typeof req?.[Symbol.asyncIterator] === 'function') {
    const chunks = []
    let size = 0
    for await (const chunk of req) {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
      size += buf.length
      if (size > maxBytes) {
        throw new Error('body too large')
      }
      chunks.push(buf)
    }
    return Buffer.concat(chunks)
  }
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    req.on('data', (c) => {
      size += c.length
      if (size > maxBytes) {
        reject(new Error('body too large'))
        req.destroy?.()
        return
      }
      chunks.push(c)
    })
    req.on('end', () => resolve(Buffer.concat(chunks)))
    req.on('error', reject)
  })
}

function header(request, name) {
  const value = request?.headers?.[name.toLowerCase()]
  return Array.isArray(value) ? value[0] : value
}

export function isLoopbackAddress(value) {
  const address = String(value || '').toLowerCase().replace(/^\[|\]$/g, '')
  return address === 'localhost' || address === 'localhost.' || address === '::1'
    || address.startsWith('127.')
    || address.startsWith('::ffff:127.')
}

/**
 * A Host authority the local machine can legitimately serve without host
 * admission: a loopback name or any IP literal. A DNS name that is not
 * `localhost` can be rebound to 127.0.0.1 by an attacker page, so it needs the
 * DSH host admission service (which owns an explicit trusted-host list).
 */
export function isLocalAuthority(value) {
  const authority = splitAuthority(value)
  if (!authority) return false
  const hostname = authority.hostname.replace(/^\[|\]$/g, '')
  return isLoopbackHostname(hostname) || isIP(hostname) !== 0
}

export function isLoopbackHostname(value) {
  const host = String(value || '').toLowerCase().replace(/^\[|\]$/g, '')
  if (host === 'localhost' || host === 'localhost.' || host === '::1') return true
  const parts = host.split('.')
  if (parts.length !== 4 || parts[0] !== '127') return false
  return parts.every((part) => /^\d{1,3}$/.test(part) && Number(part) <= 255)
}

export function isSecureRemoteBaseUrl(value) {
  try {
    const url = new URL(String(value || ''))
    return url.protocol === 'https:'
      || (url.protocol === 'http:' && isLoopbackHostname(url.hostname))
  } catch {
    return false
  }
}

function defaultPort(protocol) {
  if (protocol === 'https:') return '443'
  if (protocol === 'http:') return '80'
  return ''
}

function splitAuthority(value) {
  const raw = String(value || '').trim().toLowerCase()
  if (!raw) return null
  if (raw.startsWith('[')) {
    const end = raw.indexOf(']')
    if (end === -1) return null
    return { hostname: raw.slice(0, end + 1), port: raw.slice(end + 1).replace(/^:/, '') }
  }
  const colon = raw.lastIndexOf(':')
  if (colon === -1) return { hostname: raw, port: '' }
  return { hostname: raw.slice(0, colon), port: raw.slice(colon + 1) }
}

/**
 * Compare a URL authority against the request Host header.
 *
 * The full host and port must match: a page served from another loopback port
 * is a different origin and must not reach the write routes (#335). A missing
 * port falls back to the protocol default so `http://host` matches `Host: host`.
 */
export function sameAuthority(url, hostHeader) {
  const expected = splitAuthority(hostHeader)
  if (!expected) return false
  const hostname = String(url?.hostname || '').toLowerCase()
  if (!hostname || expected.hostname !== hostname) return false
  const fallback = defaultPort(url.protocol)
  return (expected.port || fallback) === (String(url.port || '') || fallback)
}

/** True when the request carries a body that a write route would parse. */
export function hasRequestBody(request) {
  const length = Number(header(request, 'content-length'))
  if (Number.isFinite(length) && length > 0) return true
  return Boolean(header(request, 'transfer-encoding'))
}

export function getConnection(ctx) {
  try {
    const fromCtx = ctx?.reflect?.get
      ? (ctx.reflect.get('connection') || ctx?.connection)
      : (ctx?.get ? (ctx.get('connection') || ctx?.connection) : Reflect.get(ctx || {}, 'connection'))
    if (fromCtx) return fromCtx
    if (ctx?.root) {
      return getConnection(ctx.root)
    }
    return undefined
  } catch {
    return undefined
  }
}

/** Reject unauthenticated LAN/remote writes while allowing admitted DSH and local requests (#222). */
export function isTrustedSettingsRequest(request, ctx = null, options = {}) {
  // 1. Core DSH connection auth gate (#222). assertTrustedSettingsRequest may
  // already have called it, so allow skipping the duplicate auth call safely.
  const conn = getConnection(ctx) || request?.connectionService
  const skipConnectionAuth = options?.skipConnectionAuth === true
  const admission = skipConnectionAuth
    ? { available: true, mode: 'caller', rejection: undefined }
    : connectionAuth(conn, request)
  if (!skipConnectionAuth) {
    if (admission.available && admission.rejection !== undefined) return false
    if (!admission.available) warnConnectionAuthUnavailable(ctx)
  }
  const secFetchSite = header(request, 'sec-fetch-site')
  if (secFetchSite === 'cross-site') {
    return false
  }

  const remoteLoopback = isLoopbackAddress(request?.socket?.remoteAddress)
  const hasConnectionAuth = skipConnectionAuth || admission.available

  // Never derive the origin authority from a client-supplied forwarding header:
  // a proxy that passes X-Forwarded-Host through would let the caller pick the
  // value the origin fence compares against. DSH's own host fence also binds
  // the raw Host header, and a reverse proxy is expected to preserve it.
  const host = header(request, 'host')

  // Without the host auth service, a loopback socket alone proves nothing: a
  // DNS-rebound page reaches 127.0.0.1 while keeping its own Host and
  // same-origin headers. Require the effective authority to be a loopback name
  // or an IP literal, so the origin comparison below cannot be satisfied by an
  // attacker-controlled domain.
  if (!hasConnectionAuth) {
    if (!remoteLoopback || !isLocalAuthority(host)) return false
  }
  const origin = header(request, 'origin')
  if (origin) {
    try {
      return sameAuthority(new URL(origin), host)
    } catch {
      return false
    }
  }

  const referer = header(request, 'referer')
  if (referer) {
    try {
      return sameAuthority(new URL(referer), host)
    } catch {
      return false
    }
  }

  // Requests without origin/referer (e.g. curl or internal requests): allow if loopback.
  // Sec-Fetch-Site alone is spoofable by non-browser clients and is not an auth signal.
  return remoteLoopback
}

export function publicUsage(usage) {
  if (!usage || typeof usage !== 'object') return null
  const windowView = (window) => {
    if (!window || typeof window !== 'object') return null
    return {
      percentUsed: window.percentUsed,
      remainingPercent: window.remainingPercent,
      resetsAt: window.resetsAt || null,
    }
  }
  if (usage.ok === false) {
    return {
      ok: false,
      error: typeof usage.error === 'string' ? usage.error : 'usage unavailable',
      checkedAt: usage.checkedAt,
    }
  }
  return {
    ok: true,
    plan: usage.plan || null,
    user: { email: usage.user?.email || null },
    windows: {
      fiveHour: windowView(usage.windows?.fiveHour),
      weekly: windowView(usage.windows?.weekly),
      monthly: windowView(usage.windows?.monthly),
    },
    checkedAt: usage.checkedAt,
  }
}

