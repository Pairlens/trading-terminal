// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { beforeEach, describe, expect, test } from 'bun:test'

import {
  allowRequest,
  clientBucket,
  clientIpOf,
  isCloudflareIp,
  resetRateLimiter,
  trustedEdgeFromEnv,
} from '../rate-limit'

function reqFrom(ip: string): Request {
  return new Request('http://registry.local/api/plugins/x/module', {
    headers: { 'x-forwarded-for': ip },
  })
}

describe('clientIpOf', () => {
  test('takes the first hop of x-forwarded-for', () => {
    const req = new Request('http://registry.local/', {
      headers: { 'x-forwarded-for': '203.0.113.7, 10.0.0.1' },
    })
    expect(clientIpOf(req)).toBe('203.0.113.7')
  })

  test('falls back to a shared bucket without a forwarded header', () => {
    expect(clientIpOf(new Request('http://registry.local/'))).toBe('unknown')
  })
})

describe('clientIpOf behind Cloudflare (TRUSTED_EDGE=cloudflare)', () => {
  function via(xff: string, cf?: string): Request {
    const headers: Record<string, string> = { 'x-forwarded-for': xff }
    if (cf !== undefined) headers['cf-connecting-ip'] = cf
    return new Request('http://registry.local/', { headers })
  }

  test('reads CF-Connecting-IP when the first hop is a Cloudflare server', () => {
    const req = via('172.70.1.2, 152.233.40.9', '203.0.113.7')
    expect(clientIpOf(req, 'cloudflare')).toBe('203.0.113.7')
  })

  test('reads it for IPv6 Cloudflare servers and IPv6 visitors', () => {
    const req = via('2a06:98c1:3120::3, 152.233.40.9', '2001:DB8::1')
    expect(clientIpOf(req, 'cloudflare')).toBe('2001:db8::1')
  })

  test('ignores CF-Connecting-IP sent straight to the origin', () => {
    const req = via('198.51.100.20, 152.233.40.9', '203.0.113.7')
    expect(clientIpOf(req, 'cloudflare')).toBe('198.51.100.20')
  })

  test('ignores CF-Connecting-IP while the edge is not trusted', () => {
    const req = via('172.70.1.2, 152.233.40.9', '203.0.113.7')
    expect(clientIpOf(req, 'off')).toBe('172.70.1.2')
  })

  test('never keys on the shared Cloudflare server', () => {
    expect(clientIpOf(via('172.70.1.2'), 'cloudflare')).toBe('unknown')
    expect(clientIpOf(via('172.70.1.2', 'not-an-ip'), 'cloudflare')).toBe(
      'unknown',
    )
  })

  test('matches the published ranges and nothing else', () => {
    expect(isCloudflareIp('104.16.0.1')).toBe(true)
    expect(isCloudflareIp('162.159.255.255')).toBe(true)
    expect(isCloudflareIp('2606:4700:10::6816:1')).toBe(true)
    expect(isCloudflareIp('::ffff:172.64.0.1')).toBe(true)
    expect(isCloudflareIp('104.28.0.1')).toBe(false)
    expect(isCloudflareIp('8.8.8.8')).toBe(false)
    expect(isCloudflareIp('2001:db8::1')).toBe(false)
    expect(isCloudflareIp('garbage')).toBe(false)
  })

  test('TRUSTED_EDGE parsing', () => {
    expect(trustedEdgeFromEnv({ TRUSTED_EDGE: 'cloudflare' })).toBe(
      'cloudflare',
    )
    expect(trustedEdgeFromEnv({ TRUSTED_EDGE: ' CloudFlare ' })).toBe(
      'cloudflare',
    )
    expect(trustedEdgeFromEnv({})).toBe('off')
    expect(trustedEdgeFromEnv({ TRUSTED_EDGE: 'vercel' })).toBe('off')
  })
})

describe('allowRequest', () => {
  beforeEach(() => {
    resetRateLimiter()
  })

  test('admits requests under the per-minute limit', () => {
    const now = 1_000_000
    for (let i = 0; i < 120; i++) {
      expect(allowRequest(reqFrom('198.51.100.1'), now + i)).toBe(true)
    }
  })

  test('rejects once the window budget is exhausted', () => {
    const now = 1_000_000
    for (let i = 0; i < 120; i++) allowRequest(reqFrom('198.51.100.2'), now)
    expect(allowRequest(reqFrom('198.51.100.2'), now + 1)).toBe(false)
  })

  test('tracks IPs independently', () => {
    const now = 1_000_000
    for (let i = 0; i < 121; i++) allowRequest(reqFrom('198.51.100.3'), now)
    expect(allowRequest(reqFrom('198.51.100.3'), now)).toBe(false)
    expect(allowRequest(reqFrom('198.51.100.4'), now)).toBe(true)
  })

  test('counts an IPv6 client per /64, not per address', () => {
    const now = 1_000_000
    for (let i = 0; i < 120; i++) {
      allowRequest(reqFrom(`2a01:4f8:c17:1::${(i + 1).toString(16)}`), now)
    }
    expect(allowRequest(reqFrom('2a01:4f8:c17:1:ffff::1'), now)).toBe(false)
    expect(allowRequest(reqFrom('2a01:4f8:c17:2::1'), now)).toBe(true)
  })

  test('resets after the window elapses', () => {
    const now = 1_000_000
    for (let i = 0; i < 121; i++) allowRequest(reqFrom('198.51.100.5'), now)
    expect(allowRequest(reqFrom('198.51.100.5'), now)).toBe(false)
    expect(allowRequest(reqFrom('198.51.100.5'), now + 60_001)).toBe(true)
  })
})

describe('clientBucket', () => {
  test('an IPv6 address becomes its /64, an IPv4 address stays itself', () => {
    expect(clientBucket('2600:1702:63f0:dbb0:d01f:412a:6f30:cf31')).toBe(
      '2600:1702:63f0:dbb0::/64',
    )
    expect(clientBucket('2600:1702:63F0:DBB0::1')).toBe(
      '2600:1702:63f0:dbb0::/64',
    )
    expect(clientBucket('2001:db8::42')).toBe('2001:db8::/64')
    expect(clientBucket('2001:db8:0:5::1')).toBe('2001:db8:0:5::/64')
    expect(clientBucket('198.51.100.7')).toBe('198.51.100.7')
    expect(clientBucket('unknown')).toBe('unknown')
  })
})
