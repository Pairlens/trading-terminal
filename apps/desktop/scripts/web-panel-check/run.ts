// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Opens the real desktop app and uses its Web panel, on whichever system this
 * runs. The panel is made of the system's own browser (WKWebView, WebView2,
 * WebKitGTK), so nothing short of that system says whether a change works.
 *
 *   bun run --cwd apps/terminal build:app
 *   bun apps/desktop/scripts/prepare-dist.ts
 *   bun apps/desktop/scripts/web-panel-check/run.ts --prepare
 *   cargo build --manifest-path apps/desktop/src-tauri/Cargo.toml
 *   bun apps/desktop/scripts/web-panel-check/run.ts <Pairlens> <folder>
 *
 * `--prepare` puts `inside.ts` into the built page, which then drives the app
 * from within. A build made that way is good for nothing else: build the
 * terminal again afterwards. It replaces the board of the profile it runs in.
 *
 * The websites are served from here and say twice a second how wide they are,
 * whether their video plays and what they were refused, so the report is what
 * the pages saw and not what the terminal thinks. The folder gets
 * `report.json` and a picture of the screen for every step.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { HOST, PORT } from './shared'
import type { Beat, Line, Visit } from './shared'

const HERE = import.meta.dir
const CLIENT = resolve(HERE, '../../../terminal/dist/client')
const SCRIPT = 'web-panel-check.js'
const LONGEST_MS = 6 * 60_000

if (process.argv[2] === '--prepare') {
  const built = await Bun.build({
    entrypoints: [join(HERE, 'inside.ts')],
    target: 'browser',
    minify: false,
  })
  writeFileSync(join(CLIENT, SCRIPT), await built.outputs[0].text())
  const index = join(CLIENT, 'index.html')
  const html = readFileSync(index, 'utf8')
  if (!html.includes(SCRIPT)) {
    const tag = `<script type="module" src="/${SCRIPT}"></script></head>`
    if (!html.includes('</head>')) throw new Error('no </head> in index.html')
    writeFileSync(index, html.replace('</head>', tag))
  }
  console.log('Web panel check is in the built page')
  process.exit(0)
}

const [exe, folder] = process.argv.slice(2)
if (!exe || !folder) throw new Error('usage: run.ts <Pairlens> <folder>')
const out = resolve(folder)
mkdirSync(out, { recursive: true })

// ── The websites ────────────────────────────────────────────────────

/** Says how it is doing. */
const speaks = (page: string) => `<script>
  const knownBefore = document.cookie.includes('seen=1')
  document.cookie = 'seen=1; max-age=86400; path=/'
  let key = ''
  const app = window.__TAURI_INTERNALS__
  if (!app) key = 'refused: there is no app to ask'
  else app.invoke('keychain_get', { key: 'pairlens:check' }).then(
    (value) => { key = 'ANSWERED: ' + value },
    (error) => { key = 'refused: ' + error },
  )
  setInterval(() => {
    const video = document.querySelector('video')
    const target = document.querySelector('a,video')?.getBoundingClientRect()
    fetch('/beat', { method: 'POST', body: JSON.stringify({
      page: '${page}', width: innerWidth, knownBefore, key,
      dark: matchMedia('(prefers-color-scheme: dark)').matches,
      playing: Boolean(video && !video.paused && video.currentTime > 0),
      time: video ? video.currentTime : 0,
      target: target ? { x: target.x + target.width / 2, y: target.y + target.height / 2 } : null,
      heard: Boolean(video && !video.muted),
    }) })
  }, 500)
</script>`

const website = (title: string, page: string, body: string) =>
  new Response(
    `<!doctype html><meta charset="utf-8"><title>${title}</title>
    <meta name="viewport" content="width=device-width">
    <style>
      :root { color-scheme: light dark }
      body { margin: 0; font: 16px system-ui }
      article { padding: 16px; border-bottom: 1px solid #8886 }
      video { width: 100%; display: block; background: #000 }
    </style>${body}${speaks(page)}`,
    { headers: { 'content-type': 'text/html' } },
  )

const posts = () =>
  [
    ['Ana', 'Dogecoin volume is waking up again. $DOGE'],
    ['Bo', 'Rotated out of $PEPE into $SOL this morning.'],
    ['Cleo', '$SOL and $DOGE moving together, boring until it is not.'],
  ]
    .map(
      ([who, text], i) =>
        `<article><b>${who}</b> <time datetime="${new Date(
          Date.now() - (i + 1) * 45 * 60_000,
        ).toISOString()}">earlier</time><p>${text}</p></article>`,
    )
    .join('')

/**
 * A channel like Telegram's: no tag says what a post is, and the site's header
 * lies over the older one, right where the eyes would be.
 */
const channel = () => {
  const at = Date.now() - 65 * 60_000
  const message = (when: number, height: number, text: string) =>
    `<div style="min-height: ${height}vh; padding: 16px"><p>${text}</p>
      <a><time datetime="${new Date(when).toISOString()}">earlier</time></a></div>`
  return website(
    `Channel ${at}`,
    'channel',
    `<header style="position: fixed; inset: 0 0 auto; height: 45vh; background: #38f"></header>
    <main><section>${message(at - 3 * 3_600_000, 36, 'Behind the header. $DOGE')}
    ${message(at, 40, 'The one you can read. $DOGE')}</section></main>`,
  )
}

const VIDEO = `<video muted autoplay playsinline loop src="/video.mp4"
    onclick="this.muted = false; void this.play()"></video>
  <h2>Video for the check</h2><p>Dogecoin, and nothing else.</p>`

const sites: Partial<Record<string, () => Response>> = {
  '/feed': () =>
    website(
      'Feed for the check',
      'feed',
      `${posts()}<article><a target="_blank" href="/second">A link to a new tab</a></article>`,
    ),
  '/channel': channel,
  '/second': () => website('Second page', 'second', '<h2>Second page</h2>'),
  '/video': () => website('Video for the check', 'video', VIDEO),
}

// ── What is heard ───────────────────────────────────────────────────

const beats: Record<string, Beat> = {}
const visits: Array<Visit> = []
const lines: Array<Line> = []
let second = false
const done = Promise.withResolvers<string>()

const powershell = (...args: Array<string>) => [
  'powershell',
  ...['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File'],
  resolve(HERE, '../windows-check/win.ps1'),
  ...args,
]

/** A tool of the system. When it is missing the report says what it missed. */
async function tool(command: Array<string>) {
  try {
    await Bun.spawn(command, { stdout: 'ignore', stderr: 'inherit' }).exited
  } catch (error) {
    console.log(`${command[0]} did not run: ${String(error)}`)
  }
}

function takePicture(name: string) {
  const file = join(out, `${name}.png`)
  if (process.platform === 'darwin') return tool(['screencapture', '-x', file])
  if (process.platform === 'win32') return tool(powershell('screenshot', file))
  return tool(['import', '-window', 'root', file])
}

/** A real press: systems do not let a page open a tab without one. */
function click(x: number, y: number, scale: number) {
  const at = [x, y].map((v) => String(Math.round(v)))
  if (process.platform === 'darwin') {
    const points = [x, y].map((v) => String(Math.round(v / scale)))
    return tool(['swift', join(HERE, 'click.swift'), ...points])
  }
  if (process.platform === 'win32') return tool(powershell('click', at.join()))
  return tool(['xdotool', 'mousemove', ...at, 'sleep', '0.2', 'click', '1'])
}

/** Browsers ask for a video in pieces, and WebKit takes it no other way. */
function piece(request: Request, name: string) {
  const file = Bun.file(join(HERE, name))
  const [, from, to] = /bytes=(\d+)-(\d*)/.exec(
    request.headers.get('range') ?? '',
  ) ?? [null, null, null]
  if (from === null) {
    return new Response(file, { headers: { 'accept-ranges': 'bytes' } })
  }
  const end = Math.min(to ? Number(to) : Infinity, file.size - 1)
  return new Response(file.slice(Number(from), end + 1), {
    status: 206,
    headers: {
      'accept-ranges': 'bytes',
      'content-range': `bytes ${from}-${end}/${file.size}`,
      'content-type': file.type,
    },
  })
}

const thisRun = crypto.randomUUID()

const server = Bun.serve({
  hostname: '127.0.0.1',
  port: PORT,
  idleTimeout: 60,
  async fetch(request) {
    const { pathname, search } = new URL(request.url)
    const open = { 'access-control-allow-origin': '*' }
    const site = sites[pathname]
    if (site) {
      const known = request.headers.get('cookie')?.includes('seen=1') ?? false
      visits.push({ to: pathname + search, at: Date.now(), known })
      return site()
    }
    if (pathname === '/run') return new Response(thisRun, { headers: open })
    if (pathname === '/visits') return Response.json(visits, { headers: open })
    if (pathname === '/video.mp4') return piece(request, 'video.mp4')
    if (pathname === '/beats') {
      return Response.json({ now: Date.now(), pages: beats }, { headers: open })
    }
    if (pathname === '/second-window' && request.method === 'GET') {
      return new Response('', { status: second ? 200 : 425, headers: open })
    }
    if (request.method !== 'POST') return new Response('', { status: 404 })
    const body = await request.json()
    switch (pathname) {
      case '/beat':
        beats[body.page] = { ...body, at: Date.now() }
        break
      case '/click':
        await click(body.x, body.y, body.scale)
        break
      case '/say':
        lines.push(body)
        console.log(
          `${body.ok ? 'ok  ' : 'FAIL'} ${body.check}  ${body.detail}`,
        )
        break
      case '/picture':
        await takePicture(body.name)
        break
      case '/second-window':
        second = true
        break
      case '/done':
        done.resolve('done')
    }
    return new Response('ok', { headers: open })
  },
})

// ── The app ─────────────────────────────────────────────────────────

console.log(`Opening ${exe}, websites at ${HOST}`)
const app = Bun.spawn([exe], {
  stdout: Bun.file(join(out, 'app-stdout.txt')),
  stderr: Bun.file(join(out, 'app-stderr.txt')),
})
const ending = await Promise.race([
  done.promise,
  app.exited.then((code) => `the app ended by itself with ${code}`),
  Bun.sleep(LONGEST_MS).then(() => 'it took too long'),
])
if (ending !== 'done') {
  await takePicture('the-end')
  lines.push({ check: 'The app got to the end', ok: false, detail: ending })
  console.log(`FAIL ${ending}. Last heard of the pages:`, beats)
}
app.kill()
server.stop(true)

writeFileSync(join(out, 'report.json'), JSON.stringify(lines, null, 2))
const failed = lines.filter((line) => !line.ok).length
console.log(
  failed ? `${failed} of ${lines.length} failed` : `All ${lines.length} passed`,
)
process.exit(failed ? 1 : 0)
