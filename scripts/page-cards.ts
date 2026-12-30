// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
//
// Takes the picture that a link shows when it is shared, for the main pages, for
// the page of a plugin and for the pages under /charts and /compare: the first
// screen of that page, cut down to its name and what it is about. Run with:
//
//   bun run build:marketing
//   bun scripts/page-cards.ts [slug ...]
//
// It writes apps/marketing/public/og/<page>.png, og/plugins/<slug>.png,
// og/charts/<slug>.png and og/compare/<slug>.png, committed artifacts. A plugin
// without one is shared with the picture of the site, so nothing
// breaks when a new plugin arrives before somebody runs this.
//
// It photographs the built site with the browser of the terminal's end to end
// tests. CHROMIUM_PATH points it at another one.
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { repoRoot, sharp } from './lib/brand-art.ts'
import type { BrowserType } from '../apps/terminal/node_modules/@playwright/test'

const DIST = join(repoRoot, 'apps/marketing/dist')
const OUT = join(repoRoot, 'apps/marketing/public/og')
/** How many pages are open at the same time. */
const AT_ONCE = 4

/** What is left of the first screen. */
const CARD = `
  html { scrollbar-gutter: auto; }
  body { overflow: hidden; }
  .pds-header-links, .pds-header-pill, .pds-header [data-launch-terminal],
  .pds-header .pds-menu, .site-back, .plugin-foot, .plugin-window,
  .plugin-looks, .catalog-lead, .catalog-strip, .catalog-shelf > .pds-heading,
  [data-cookie-banner] { display: none !important; }
  .pds-header { zoom: 1.7; --space-gutter: calc(60px / 1.7); }
  .plugin-top { height: 630px; --space-gutter: 60px; }
  .plugin-hero { position: absolute; inset: auto 0 0; padding: 0 60px 26px; }
  .plugin-hero .pds-bubble { font-size: 44px; }

  .catalog { --space-gutter: 60px; }
  .catalog-hero { padding-bottom: 34px; }
  .catalog-hero .pds-bubble { font-size: 44px; }
  .catalog-hero .pds-answer { margin-bottom: 0; font-size: 132px; }
  .catalog-shelf { padding-top: 40px; }
  .catalog-room { margin-top: 0; }
`

/** The main pages open each in a way of their own, so all that stays is the
 * question and its answer, at the bottom of the colour they stand on. */
const TITLE_CARD = `
  .card-ground { position: fixed !important; inset: 0; z-index: 9; }
  .card-ground h1 {
    position: fixed; inset: auto 60px 44px; z-index: 10;
    display: block; margin: 0; padding: 0; text-align: left;
  }
  .card-ground h1 .pds-bubble {
    max-width: none; font-size: 44px; white-space: nowrap;
  }
  .card-ground h1 .pds-answer {
    display: block; margin: 26px 0 0; width: auto; line-height: 0.98;
  }
`

/** Leaves the title and the logo of a page, and makes the answer as large as it
 * can be. Runs in the page. */
function onlyTheTitle() {
  const title = document.querySelector('h1')!
  // The dark ground of the page itself has no colour of its own to go by.
  const ground = title.closest('.pds-field') ?? title.closest('section')!
  ground.classList.add('card-ground')
  for (let at: Element = title; at !== document.body; at = at.parentElement!)
    for (const other of at.parentElement!.children)
      if (other !== at && !other.querySelector('.pds-header-logo, .pds-header'))
        if (!other.matches('.pds-header, script, style, link'))
          (other as HTMLElement).style.setProperty(
            'display',
            'none',
            'important',
          )
  // The page of the AI says it in letters of another size, and once more for
  // whoever cannot see them.
  const answer = title.querySelector<HTMLElement>('.pds-answer, .pds-hidden')!
  answer.className = 'pds-answer'
  for (const twin of title.querySelectorAll('[aria-hidden]')) twin.remove()
  // How many plugins there are is true for a week. A picture stays for months.
  const counted = /^\s*\d+\s+(\w)/.exec(answer.textContent)
  if (counted)
    answer.textContent = answer.textContent.replace(
      counted[0],
      counted[1].toUpperCase(),
    )
  for (let size = 170; size > 60; size -= 2) {
    answer.style.setProperty('font-size', `${size}px`, 'important')
    if (answer.scrollWidth <= 1080 && answer.offsetHeight <= 330) break
  }
}

const { chromium } = createRequire(
  join(repoRoot, 'apps/terminal/package.json'),
)('@playwright/test') as { chromium: BrowserType }

/** The address of every page in a folder of the build, and its picture. */
function pagesIn(
  folder: string,
  to = folder,
): Array<{ path: string; slug: string; to: string }> {
  return readdirSync(join(DIST, folder), { withFileTypes: true })
    .filter((it) => existsSync(join(DIST, folder, it.name, 'index.html')))
    .map(({ name }) => ({ path: `/${folder}/${name}/`, slug: name, to }))
}

/** The pages of the top bar and the footer that have a title of their own. */
const MAIN = [
  'affiliates',
  'mcp',
  'headless',
  'ai',
  'browser',
  'charts',
  'connectors',
  'compare',
  'install',
  'licensing',
  'plugins',
]

const asked = process.argv.slice(2)
const queue = [
  ...MAIN.map((slug) => ({ path: `/${slug}/`, slug, to: '' })),
  ...pagesIn('plugins'),
  ...pagesIn('plugins/community', 'plugins'),
  ...pagesIn('charts'),
  ...pagesIn('compare'),
].filter(({ slug }) => asked.length === 0 || asked.includes(slug))
if (queue.length === 0) throw new Error('No such page. Build the site first.')

const server = Bun.serve({
  port: 0,
  fetch(request) {
    const { pathname } = new URL(request.url)
    const file = pathname.endsWith('/') ? `${pathname}index.html` : pathname
    return new Response(Bun.file(join(DIST, decodeURIComponent(file))))
  },
  error: () => new Response(null, { status: 404 }),
})
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
})
for (const { to } of queue) mkdirSync(join(OUT, to), { recursive: true })

const total = queue.length
let bytes = 0
async function work() {
  const page = await browser.newPage({
    viewport: { width: 1200, height: 630 },
    reducedMotion: 'reduce',
  })
  for (let next = queue.shift(); next; next = queue.shift()) {
    await page.goto(new URL(next.path, server.url).href)
    await page.addStyleTag({ content: CARD })
    await page.evaluate(() => document.fonts.ready)
    if (next.to === '' || next.to === 'compare') {
      await page.addStyleTag({ content: TITLE_CARD })
      await page.evaluate(onlyTheTitle)
    }
    const png = await sharp(await page.screenshot())
      .png({ palette: true, colours: 128, effort: 10 })
      .toBuffer()
    writeFileSync(join(OUT, next.to, `${next.slug}.png`), png)
    bytes += png.length
  }
}
await Promise.all(Array.from({ length: AT_ONCE }, work))
await browser.close()
await server.stop(true)
console.log(`${total} cards, ${Math.round(bytes / 1024)} KB`)
