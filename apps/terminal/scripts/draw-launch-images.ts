// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
//
// Draws the pictures of `launch-images.ts` into `public/launch/`. Run it when
// the outline of a phone's first screen has changed (a test says so):
//
//   bun run build:app && bun run scripts/draw-launch-images.ts
//
// It opens the build in Chromium without its code, so what stands there is the
// outline, and takes a picture of it per iPhone. They are committed, because
// the machine that builds the site has no browser.
//
// `CHROMIUM` names a browser of your own when Playwright has none.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import { chromium } from '@playwright/test'
import { sharp } from '../../../scripts/lib/brand-art'
import { IPHONES, LAUNCH_MARK, launchImage, outlineMark } from './launch-images'
import { drawOutline } from './outline'

const at = (path: string) => fileURLToPath(new URL(path, import.meta.url))
const BUILD = at('../dist/client/')
const PUBLIC = at('../public/')

if (!existsSync(`${BUILD}_shell.html`)) {
  throw new Error('No build to draw from. Run `bun run build:app` first.')
}
const shell = readFileSync(`${BUILD}_shell.html`, 'utf8')
if (!shell.includes(drawOutline())) {
  throw new Error('The build has another outline. Run `bun run build:app`.')
}

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM,
})
mkdirSync(`${PUBLIC}launch`, { recursive: true })
for (const phone of IPHONES) {
  const page = await browser.newPage({
    viewport: { width: phone.width, height: phone.height },
    deviceScaleFactor: phone.scale,
    isMobile: true,
    hasTouch: true,
    locale: 'en-US',
  })
  await page.route('**/*', async (route) => {
    const { pathname } = new URL(route.request().url())
    if (pathname === '/') {
      return route.fulfill({ body: shell, contentType: 'text/html' })
    }
    const file = BUILD + pathname.slice(1)
    if (pathname.endsWith('.js') || !existsSync(file)) return route.abort()
    return route.fulfill({ path: file })
  })
  await page.goto('http://outline.test/')
  await page.addStyleTag({
    content: `
      #pl-boot .pl-mobile-root {
        --pl-lid: ${phone.top}px;
        --pl-safe-bottom: ${phone.bottom}px;
      }
      #pl-boot [data-boot-word] { visibility: hidden; }
    `,
  })
  await page.locator('[data-boot-screen="discover"]').waitFor()
  const picture = await page.screenshot({ animations: 'disabled' })
  // A few flat colours: a palette holds them in a fraction of the size.
  await sharp(picture)
    .png({ palette: true, effort: 10 })
    .toFile(PUBLIC + launchImage(phone))
  await page.close()
}
await browser.close()
writeFileSync(PUBLIC + LAUNCH_MARK, `${outlineMark(drawOutline())}\n`)
console.log(`[launch] drew ${IPHONES.length} pictures`)
