// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { CATEGORIES } from './catalog'
import { fullCatalog } from './community'
import { authenticate } from './auth'
import { allowRequest } from './rate-limit'
import { withSignature } from './signing'
import type {
  RegistryCategoriesResponse,
  RegistryEntitlementTiersResponse,
  RegistryFeaturedResponse,
  RegistryHealthResponse,
  RegistryListResponse,
  RegistryPluginDetailResponse,
  RegistryVersionsResponse,
} from '@pairlens/shared/registry-types'

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
}

function json<T>(data: T, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
  })
}

function notFound(message = 'Not found'): Response {
  return json({ error: message }, 404)
}

function unauthorized(message = 'Authentication required'): Response {
  return json({ error: message }, 401)
}

function tooManyRequests(): Response {
  return json({ error: 'Rate limit exceeded' }, 429)
}

/**
 * The registry has spent its budget of session checks for now (see auth.ts).
 * 503, not 401: the terminal reads 401 as "sign in", and the user is signed in.
 */
function busy(): Response {
  return new Response(
    JSON.stringify({
      error: 'Too many sign-in checks right now. Try again in a minute.',
    }),
    {
      status: 503,
      headers: {
        'Content-Type': 'application/json',
        'Retry-After': '60',
        ...CORS_HEADERS,
      },
    },
  )
}

/** Runs the auth gate; null means the request may proceed. */
async function gate(req: Request): Promise<Response | null> {
  if (!allowRequest(req)) return tooManyRequests()
  const verdict = await authenticate(req)
  if (verdict === 'busy') return busy()
  if (verdict !== 'ok') return unauthorized()
  return null
}

/**
 * The registry is read-only. Every route below is a read, and the router
 * matches on the path alone, so without this gate a POST, PUT, PATCH or
 * DELETE was answered exactly like a GET, with a 200. Nothing was ever
 * written, but a scanner (or a person reading the logs) took "DELETE 200" for
 * a write that went through. Refusing them makes the logs say what happened.
 */
export const ALLOWED_METHODS = 'GET, HEAD, OPTIONS'

function methodNotAllowed(): Response {
  return new Response(JSON.stringify({ error: 'Method not allowed' }), {
    status: 405,
    headers: {
      'Content-Type': 'application/json',
      Allow: ALLOWED_METHODS,
      ...CORS_HEADERS,
    },
  })
}

// ---------------------------------------------------------------------------
// Router
// ---------------------------------------------------------------------------

export async function handleRequest(req: Request): Promise<Response> {
  const url = new URL(req.url)
  const { pathname } = url

  // CORS preflight
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS })
  }

  // Read-only: anything but GET and HEAD is refused before routing.
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return methodNotAllowed()
  }

  // ── Public endpoints (no auth required) ─────────────────────────

  // GET /health
  if (pathname === '/health') {
    const body: RegistryHealthResponse = { status: 'ok', version: '0.1.0' }
    return json(body)
  }

  // GET /api/plugins/featured
  if (pathname === '/api/plugins/featured') {
    const plugins = fullCatalog()
      .filter((entry) => entry.featured === true)
      .map(withSignature)
    const body: RegistryFeaturedResponse = { plugins }
    return json(body)
  }

  // GET /api/categories
  if (pathname === '/api/categories') {
    const body: RegistryCategoriesResponse = { categories: CATEGORIES }
    return json(body)
  }

  // GET /api/entitlement-tiers
  if (pathname === '/api/entitlement-tiers') {
    const body: RegistryEntitlementTiersResponse = {
      tiers: [
        { id: 'free', label: 'Free', order: 0 },
        { id: 'pro', label: 'Pro', order: 1 },
        { id: 'max', label: 'Max', order: 2 },
      ],
    }
    return json(body)
  }

  // GET /api/plugins/:id/versions
  const versionsMatch = pathname.match(/^\/api\/plugins\/([^/]+)\/versions$/)
  if (versionsMatch) {
    const id = versionsMatch[1]
    const plugin = fullCatalog().find((entry) => entry.manifest.id === id)
    if (!plugin) return notFound(`Plugin "${id}" not found`)
    const body: RegistryVersionsResponse = {
      pluginId: plugin.manifest.id,
      versions: plugin.versions ?? [
        {
          version: plugin.manifest.version,
          publishedAt: plugin.updatedAt ?? new Date().toISOString(),
        },
      ],
    }
    return json(body)
  }

  // GET /api/plugins/:id
  const pluginDetailMatch = pathname.match(/^\/api\/plugins\/([^/]+)$/)
  if (pluginDetailMatch) {
    const id = pluginDetailMatch[1]
    const plugin = fullCatalog().find((entry) => entry.manifest.id === id)
    if (!plugin) {
      return notFound(`Plugin "${id}" not found`)
    }
    const body: RegistryPluginDetailResponse = { plugin: withSignature(plugin) }
    return json(body)
  }

  // GET /api/plugins?category=<slug>
  if (pathname === '/api/plugins') {
    const category = url.searchParams.get('category')
    const catalog = fullCatalog()
    const plugins = (
      category
        ? catalog.filter((entry) => entry.category === category)
        : catalog
    ).map(withSignature)
    const body: RegistryListResponse = { plugins, categories: CATEGORIES }
    return json(body)
  }

  // ── Auth-gated endpoints (login required to download) ───────────

  // GET /api/plugins/:id/module — requires auth
  const moduleMatch = pathname.match(/^\/api\/plugins\/([^/]+)\/module$/)
  if (moduleMatch) {
    const refused = await gate(req)
    if (refused) return refused
    const id = moduleMatch[1]
    const plugin = fullCatalog().find((entry) => entry.manifest.id === id)
    if (!plugin) return notFound(`Plugin "${id}" not found`)
    if (!plugin.moduleUrl) {
      return notFound(
        `Plugin "${id}" has no downloadable module (bundled only)`,
      )
    }
    // If moduleUrl is a local path, resolve and serve it
    if (plugin.moduleUrl.startsWith('/static/')) {
      const filePath = new URL(`..${plugin.moduleUrl}`, import.meta.url)
      try {
        const file = Bun.file(filePath)
        if (await file.exists()) {
          return new Response(file, {
            headers: {
              'Content-Type': 'application/javascript',
              'Cache-Control': 'public, max-age=31536000, immutable',
              ...CORS_HEADERS,
            },
          })
        }
      } catch {
        // Fall through to 404
      }
      return notFound(`Module for "${id}" not found`)
    }
    return Response.redirect(plugin.moduleUrl, 302)
  }

  // GET /static/modules/:filename — requires auth. Community bundles live in
  // the community/ subfolder; the capture group forbids any other separator,
  // so path traversal cannot escape static/modules/.
  const staticMatch = pathname.match(
    /^\/static\/modules\/((?:community\/)?[^/]+\.js)$/,
  )
  if (staticMatch) {
    const refused = await gate(req)
    if (refused) return refused
    const filename = staticMatch[1]
    const filePath = new URL(`../static/modules/${filename}`, import.meta.url)
    try {
      const file = Bun.file(filePath)
      if (await file.exists()) {
        return new Response(file, {
          headers: {
            'Content-Type': 'application/javascript',
            'Cache-Control': 'public, max-age=31536000, immutable',
            ...CORS_HEADERS,
          },
        })
      }
    } catch {
      // Fall through to 404
    }
    return notFound(`Module "${filename}" not found`)
  }

  return notFound()
}
