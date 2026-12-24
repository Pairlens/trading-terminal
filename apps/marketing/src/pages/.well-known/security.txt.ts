// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// /.well-known/security.txt (RFC 9116): where to report a vulnerability. The
// policy itself is SECURITY.md in the repo, so this file only points at it.
//
// It is an endpoint rather than a file in public/ because `Expires` is
// mandatory and the RFC asks for less than a year ahead. Stamped at build time,
// it moves forward with every deploy instead of lapsing quietly.
//
// Cloudflare can publish this file too, but only on hostnames it proxies, and
// this site goes straight to Vercel.
import type { APIRoute } from 'astro'
import { SITE } from '@/lib/site'

const DAYS_VALID = 350

export const GET: APIRoute = () => {
  const expires = new Date(Date.now() + DAYS_VALID * 24 * 60 * 60 * 1000)

  const body = [
    `Contact: ${SITE.repo}/security/advisories/new`,
    `Expires: ${expires.toISOString().replace(/\.\d{3}Z$/, 'Z')}`,
    `Policy: ${SITE.repo}/blob/main/SECURITY.md`,
    `Canonical: ${SITE.url}/.well-known/security.txt`,
    '',
  ].join('\n')

  return new Response(body, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  })
}
