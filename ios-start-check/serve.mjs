// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// The new build the way Vercel serves it, and two pages that only show what iOS does.
import { createServer } from 'node:http'
import { existsSync, readFileSync, appendFileSync } from 'node:fs'
import { extname } from 'node:path'
const root = process.argv[2]
const types = {
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.html': 'text/html',
  '.json': 'application/json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
}
// 'late' was added to the Home Screen before the page had a picture.
const probe = (kind, capable = kind !== 'bare', picture = capable) =>
  `<!doctype html><html style="background:#0a0806;color:#fff"><head><meta name=viewport content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="theme-color" content="#0a0806">${capable ? '<meta name="apple-mobile-web-app-capable" content="yes">' : ''}<link rel=manifest href="/${kind}.json"><link rel="apple-touch-icon" href="/apple-touch-icon.png">${kind === 'bare' || picture ? `<link rel="apple-touch-startup-image" media="(device-width: 402px) and (device-height: 874px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)" href="/red.png">` : ''}<title>Probe</title></head><body style="margin:0;font:20px system-ui"><div style="position:fixed;inset:0;border:3px solid #0f0;box-sizing:border-box;padding:120px 20px" id=o></div><i style="position:fixed;top:env(safe-area-inset-top);left:0;width:100px;height:3px;background:#0ff"></i><script>const m=()=>{const s=document.createElement('div');s.style.cssText='position:fixed;visibility:hidden;padding:env(safe-area-inset-top) 0 env(safe-area-inset-bottom)';document.body.append(s);const c=getComputedStyle(s);o.innerText=['inner '+innerWidth+'x'+innerHeight,'screen '+screen.width+'x'+screen.height,'top '+c.paddingTop+' bottom '+c.paddingBottom,'standalone '+navigator.standalone,matchMedia('(display-mode: standalone)').matches,'scheme dark '+matchMedia('(prefers-color-scheme: dark)').matches,navigator.userAgent].join('\\n');fetch('/say?'+encodeURIComponent(o.innerText))};m();setTimeout(m,1500)</script></body></html>`
createServer(async (q, r) => {
  const path = new URL(q.url, 'http://x').pathname
  appendFileSync(
    '/tmp/ios-start/asked.txt',
    `${Date.now() / 1000} ${decodeURIComponent(q.url).slice(0, 400)}\n`,
  )
  if (path === '/say') return r.writeHead(204).end()
  if (path === '/warm')
    return r
      .writeHead(200, { 'content-type': 'text/html' })
      .end('<!doctype html><title>Warm</title><h1>Warm')
  if (/^\/(probe|bare|late)\.json$/.test(path))
    return r.writeHead(200, { 'content-type': 'application/json' }).end(
      JSON.stringify({
        id: path.slice(0, -5),
        name: 'Probe',
        short_name: 'Probe',
        start_url: path.slice(0, -5),
        scope: '/',
        display: 'standalone',
        background_color: '#0a0806',
        theme_color: '#0a0806',
        icons: [{ src: '/logo192.png', sizes: '192x192', type: 'image/png' }],
      }),
    )
  if (path === '/probe' || path === '/bare' || path === '/late') {
    const asApp = !/Version\//.test(q.headers['user-agent'] ?? '')
    if (asApp) await new Promise((d) => setTimeout(d, 2000))
    return r
      .writeHead(200, {
        'content-type': 'text/html',
        'cache-control': 'max-age=0, must-revalidate',
      })
      .end(
        path === '/late' && !asApp
          ? probe('late', false, false)
          : probe(path.slice(1)),
      )
  }
  const file =
    path === '/red.png'
      ? new URL('site/red.png', import.meta.url).pathname
      : root + path
  const found = path !== '/' && existsSync(file)
  const body = readFileSync(found ? file : root + '/_shell.html')
  r.writeHead(200, {
    'content-type': found
      ? (types[extname(path)] ?? 'application/octet-stream')
      : 'text/html',
    'cache-control': path.startsWith('/assets/')
      ? 'public, max-age=31536000, immutable'
      : 'max-age=0, must-revalidate',
  }).end(body)
}).listen(4180, () => console.log('up'))
