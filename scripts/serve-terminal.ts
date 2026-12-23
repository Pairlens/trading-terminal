// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { file, serve } from 'bun'

const root = import.meta.dir + '/../apps/terminal/dist/client'
const shell = file(root + '/_shell.html')
if (!(await shell.exists())) {
  throw new Error('Missing dist/client/_shell.html. Build the terminal first.')
}

serve({
  hostname: '127.0.0.1',
  port: 4173,
  async fetch(request) {
    const { pathname } = new URL(request.url)
    // Only navigations get the SPA fallback. A broken asset must fail as such.
    const navigation = request.headers.get('accept')?.includes('text/html')
    // go.html is a page of its own, and the one thing it asks for is a venue's
    // sign-up link (vercel.json has the full policy).
    if (pathname === '/go.html') {
      return new Response(file(root + pathname), {
        headers: {
          'Content-Security-Policy': 'connect-src https://api.pairlens.finance',
        },
      })
    }
    const body = pathname === '/' || navigation ? shell : file(root + pathname)
    if (!(await body.exists())) return new Response(null, { status: 404 })
    return new Response(body, {
      // Also confine market-data workers, outside page-level routing.
      headers: { 'Content-Security-Policy': "connect-src 'self'" },
    })
  },
})
