// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Per-IP fixed-window rate limiter for the auth-gated download endpoints.
 *
 * Purpose: cap the cost of token-spray attacks. Every unknown Bearer token on
 * a gated endpoint costs a session-verification round trip to the App Server
 * and a verdict-cache entry — limiting per client IP bounds both.
 *
 * In-memory and per-process by design (the registry is a single instance; a
 * restart resetting counters is fine). Fails open only in the sense that a
 * brand-new window admits traffic again — verification itself still fails
 * closed in auth.ts.
 *
 * Client IP: Railway (and most proxies) set `x-forwarded-for`; the first hop
 * is the client. Falls back to a shared bucket when no IP is derivable, which
 * only matters when running directly exposed without a proxy.
 *
 * Behind Cloudflare (`TRUSTED_EDGE=cloudflare`) the first hop is a Cloudflare
 * server that many visitors share, and the visitor arrives in
 * `CF-Connecting-IP`, which Cloudflare sets on every request it proxies and
 * overwrites when a client sends its own. Anyone can send that header straight
 * to Railway, so it is read only when the first hop is inside Cloudflare's
 * published ranges; any other request is keyed on its first hop as before.
 */

const WINDOW_MS = 60_000
const DEFAULT_LIMIT = 120
const MAX_TRACKED_IPS = 10_000

const LIMIT = (() => {
  const parsed = Number.parseInt(process.env.REGISTRY_RATE_LIMIT ?? '', 10)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_LIMIT
})()

type Window = { count: number; windowStart: number }
const windows = new Map<string, Window>()

export type TrustedEdge = 'off' | 'cloudflare'

/** `TRUSTED_EDGE=cloudflare` turns it on; anything else is off. */
export function trustedEdgeFromEnv(
  env: Record<string, string | undefined> = process.env,
): TrustedEdge {
  return env.TRUSTED_EDGE?.trim().toLowerCase() === 'cloudflare'
    ? 'cloudflare'
    : 'off'
}

const TRUSTED_EDGE = trustedEdgeFromEnv()

/** Cloudflare's proxy ranges, https://www.cloudflare.com/ips (2026-12-21). */
export const CLOUDFLARE_RANGES = [
  '173.245.48.0/20',
  '103.21.244.0/22',
  '103.22.200.0/22',
  '103.31.4.0/22',
  '141.101.64.0/18',
  '108.162.192.0/18',
  '190.93.240.0/20',
  '188.114.96.0/20',
  '197.234.240.0/22',
  '198.41.128.0/17',
  '162.158.0.0/15',
  '104.16.0.0/13',
  '104.24.0.0/14',
  '172.64.0.0/13',
  '131.0.72.0/22',
  '2400:cb00::/32',
  '2606:4700::/32',
  '2803:f800::/32',
  '2405:b500::/32',
  '2405:8100::/32',
  '2a06:98c0::/29',
  '2c0f:f248::/32',
]

const IPV4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/

function ipv4ToInt(ip: string): number | null {
  const m = IPV4.exec(ip)
  if (!m) return null
  const parts = m.slice(1).map(Number)
  if (parts.some((p) => p > 255)) return null
  return (
    ((parts[0] << 24) | (parts[1] << 16) | (parts[2] << 8) | parts[3]) >>> 0
  )
}

/** The eight 16-bit words of an IPv6 address, or null. */
function ipv6Words(ip: string): Array<number> | null {
  if (!ip.includes(':') || !/^[0-9a-f:]+$/.test(ip)) return null
  const halves = ip.split('::')
  if (halves.length > 2) return null
  const head = halves[0] ? halves[0].split(':') : []
  const tail = halves.length === 2 && halves[1] ? halves[1].split(':') : []
  const missing = 8 - head.length - tail.length
  if (halves.length === 1 ? missing !== 0 : missing < 1) return null
  const words = [...head, ...Array<string>(missing).fill('0'), ...tail]
  if (words.some((w) => w.length === 0 || w.length > 4)) return null
  return words.map((w) => parseInt(w, 16))
}

/** Lowercases and strips brackets, an IPv4-mapped prefix and an IPv4 port. */
function normalizeIp(raw: string): string {
  let ip = raw.trim().toLowerCase()
  if (ip.startsWith('[')) ip = ip.slice(1, ip.indexOf(']'))
  if (ip.startsWith('::ffff:') && IPV4.test(ip.slice(7))) ip = ip.slice(7)
  const v4WithPort = /^(\d{1,3}(?:\.\d{1,3}){3}):\d+$/.exec(ip)
  if (v4WithPort) ip = v4WithPort[1]!
  return ip
}

function inRange(ip: string, range: string): boolean {
  const [base = '', bitsRaw] = range.split('/')
  const bits = Number(bitsRaw)
  if (range.includes(':')) {
    const a = ipv6Words(ip)
    const b = ipv6Words(base)
    if (!a || !b || !Number.isInteger(bits) || bits < 0 || bits > 128) {
      return false
    }
    for (let i = 0; i < 8; i++) {
      const take = Math.min(16, Math.max(0, bits - i * 16))
      if (take === 0) return true
      const mask = (0xffff << (16 - take)) & 0xffff
      if ((a[i] & mask) !== (b[i] & mask)) return false
    }
    return true
  }
  const ipInt = ipv4ToInt(ip)
  const baseInt = ipv4ToInt(base)
  if (ipInt === null || baseInt === null) return false
  if (!Number.isInteger(bits) || bits < 0 || bits > 32) return false
  if (bits === 0) return true
  const mask = (~0 << (32 - bits)) >>> 0
  return (ipInt & mask) === (baseInt & mask)
}

export function isCloudflareIp(raw: string): boolean {
  const ip = normalizeIp(raw)
  return CLOUDFLARE_RANGES.some((range) => inRange(ip, range))
}

function isIp(ip: string): boolean {
  return ipv4ToInt(ip) !== null || ipv6Words(ip) !== null
}

export function clientIpOf(
  req: Request,
  edge: TrustedEdge = TRUSTED_EDGE,
): string {
  const forwarded = req.headers.get('x-forwarded-for')
  const first = forwarded?.split(',')[0]?.trim()
  if (!first) return 'unknown'
  if (edge !== 'cloudflare' || !isCloudflareIp(first)) return first
  // Through Cloudflare. Cloudflare always sends the header, so a request
  // without a usable one shares a bucket rather than being keyed on the
  // Cloudflare server every visitor behind it shares.
  const visitor = normalizeIp(req.headers.get('cf-connecting-ip') ?? '')
  return isIp(visitor) ? visitor : 'unknown'
}

/**
 * The key a client is counted under: an IPv4 address as it is, an IPv6
 * address as its /64 (`2001:db8:1:2::/64`).
 *
 * Cloudflare answers on IPv6, so since the registry went behind it
 * (2026-12-21) IPv6 visitors arrive as themselves. One subscriber, phone or
 * VPS holds a whole /64; counting the exact address would let one client
 * step to the next address forever, and fill `windows` until every new
 * visitor is refused. The App Server keys IPv6 the same way.
 */
export function clientBucket(raw: string): string {
  const ip = normalizeIp(raw)
  const words = ipv6Words(ip)
  if (!words) return ip
  const prefix = words.slice(0, 4).map((w) => w.toString(16))
  // Drop trailing zero words so the key reads like the address it covers.
  while (prefix.length > 0 && prefix[prefix.length - 1] === '0') prefix.pop()
  return `${prefix.join(':')}::/64`
}

/**
 * Returns true when the request is within the per-IP budget; false when it
 * should be rejected with 429.
 */
export function allowRequest(req: Request, now = Date.now()): boolean {
  const ip = clientBucket(clientIpOf(req))
  const entry = windows.get(ip)

  if (!entry || now - entry.windowStart >= WINDOW_MS) {
    // Bound memory before admitting a new IP: drop expired windows first.
    if (!entry && windows.size >= MAX_TRACKED_IPS) {
      for (const [key, value] of windows) {
        if (now - value.windowStart >= WINDOW_MS) windows.delete(key)
      }
      // Under sustained attack from >MAX_TRACKED_IPS live addresses, refuse
      // new IPs rather than growing without bound.
      if (windows.size >= MAX_TRACKED_IPS) return false
    }
    windows.set(ip, { count: 1, windowStart: now })
    return true
  }

  entry.count += 1
  return entry.count <= LIMIT
}

/** Test hook: clear all tracked windows. */
export function resetRateLimiter(): void {
  windows.clear()
}
