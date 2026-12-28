// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// Repair the per-route asset links baked into the SPA shell.
//
// TanStack Router emits the assets of every route the current URL matched:
// a `<link rel="modulepreload">` per script chunk, and a
// `<link rel="stylesheet" data-precedence="default">` per style chunk. Under SSR that is
// right, because each response carries the assets for the page it is. In SPA
// mode there is ONE `_shell.html`, prerendered at `spa.maskPath` (default `/`)
// and then served for every URL (see `vercel.json`, and the Tauri bundle,
// which both answer every path with this file), so the list it carries
// describes one route and is wrong for all the others. The two kinds are wrong
// in opposite directions, so they get opposite treatment.
//
// PRELOADS ARE REPLACED. Measured on this app: 163 preloads baked from `/`,
// which made `/onboarding` fetch 180 chunks / 7.2 MB instead of 51 chunks /
// 6.1 MB. The terminal layout, the plugin provider and the assistant dock all
// came down before a first-run visitor had picked a language. What goes in
// instead is what every address needs, and a few lines that ask for the
// phone's shell only on a phone, see `ask-ahead.ts`. They stand at the top of
// the head, so the stylesheets do not hold them up, and behind the import map:
// a browser that has begun to load modules takes no import map any more, and
// without it no plugin loads.
//
// STYLESHEETS ARE COMPLETED TO THE UNION. Dropping them instead breaks
// hydration: React treats a `<link rel="stylesheet">` in `<head>` as a
// hoistable resource keyed by href, and a route whose CSS chunk is NOT already
// in the document renders one during the hydration pass — which React cannot
// reconcile, so it tears the whole tree down with a mismatch and logs it. `/`
// bakes `use-sign-in-flow-*.css`, so `/onboarding` failed on its own
// `onboarding-*.css` whether the baked link was left in place (wrong href) or
// removed (no href). `/bots`, which contributes no CSS of its own, was fine
// either way. Linking every style chunk fixes all of them at once: the set a
// route renders is then always a subset of what the document already has, and
// a superset in `<head>` is what React tolerates. It is also the honest shape
// for one shell serving every path. The whole union is small (four chunks,
// ~19 KB here) because the app's real CSS is the single Tailwind entry the
// root route links through `head()`, and that one is on every page already.
//
// Setting `maskPath` to a route with a smaller graph is not a fix for either
// half: the prerenderer fetches that path and fails on a 404, and any real
// route bakes in ITS assets for everyone else.
//
// THE OUTLINE IS DRAWN IN. A phone shows it until the code has run, see
// `src/lib/boot-screen.ts`. It is rendered here and not in the app, so that no
// browser ever downloads the code that draws it.
//
// THE PICTURES FOR AN IPHONE'S HOME SCREEN ARE NAMED. They are what it shows
// before there is a page at all, see `launch-images.ts`. The ground of the page
// is dark from its first line for the same reason, see `first-ground.ts`.
//
// THE POLICY COMES LAST. It names the scripts of the page by their text, so
// nothing may touch one behind it, see `script-policy.ts`.
//
// Runs after `vite build` (see the `build:internal` script), because the shell
// is written by the prerender pass at the very end of the build, after every
// Vite plugin hook has already fired.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'

import { BOOT_ID } from '../src/lib/boot-screen'
import { startLinks } from './ask-ahead'
import { START_FILES } from './client-chunks'
import { firstGround } from './first-ground'
import { launchLinks } from './launch-images'
import { refuseTopLevelAwait } from './no-top-level-await'
import { drawOutline } from './outline'
import { withScriptPolicy } from './script-policy'
import type { StartFiles } from './client-chunks'

const CLIENT_DIR = new URL('../dist/client/', import.meta.url)
const SHELL = new URL('_shell.html', CLIENT_DIR)

const PRELOAD_LINK = /<link rel="modulepreload"[^>]*>/g
// React now hoists the app and route stylesheets with the same precedence.
// Keep the original links and their order, and add only missing chunks.
const STYLESHEET_LINK = /<link rel="stylesheet" href="([^"]+)"[^>]*>/g

const IMPORT_MAP = /<script type="importmap">[^<]*<\/script>/

refuseTopLevelAwait(new URL('assets/', CLIENT_DIR))

const html = readFileSync(SHELL, 'utf8')

const preloads = html.match(PRELOAD_LINK)?.length ?? 0
if (preloads === 0) {
  // Either the router stopped baking preloads or the markup changed shape.
  // Not fatal — the build is still correct, just heavier than it should be —
  // but it should be loud, because the regression is invisible otherwise.
  console.warn(
    '[shell] no modulepreload links found; the shell may have changed shape',
  )
}

const sheets = [...html.matchAll(STYLESHEET_LINK)]
// The root route imports styles.css?url. Recognize Vite's hashed output
// rather than mistaking a route stylesheet for the app's Tailwind entry.
const appSheet = sheets.find(([, href]) =>
  /\/styles(?:-[^"/]+)?\.css$/.test(href),
)
if (!appSheet) {
  // Without it every page paints unstyled, and the union below has no anchor
  // and no way to work out where the assets live.
  throw new Error(
    '[shell] no app stylesheet link found in the prerendered shell',
  )
}
const appSheetHref = appSheet[1]
const linked = new Set(sheets.map(([, href]) => href))
const assetDir = appSheetHref.slice(0, appSheetHref.lastIndexOf('/'))

const styleChunks = readdirSync(new URL(`.${assetDir}/`, CLIENT_DIR))
  .filter((file) => file.endsWith('.css'))
  .map((file) => `${assetDir}/${file}`)
  .filter((href) => !linked.has(href))
  .sort()

const union = styleChunks
  .map(
    (href) =>
      `<link rel="stylesheet" href="${href}" data-precedence="default"/>`,
  )
  .join('')

const outline = drawOutline()
const outlinePlace = new RegExp(`(<div[^>]* id="${BOOT_ID}"[^>]*>)(</div>)`)
if (!outlinePlace.test(html)) {
  throw new Error('[shell] no place for the outline in the prerendered shell')
}

const importMap = html.match(IMPORT_MAP)?.[0]
if (!importMap)
  throw new Error('[shell] no import map in the prerendered shell')
const files = JSON.parse(readFileSync(START_FILES, 'utf8')) as StartFiles

const firstSheet = sheets[0][0]
const lastSheet = sheets[sheets.length - 1][0]
const fixed = html
  .replace(PRELOAD_LINK, '')
  .replace(lastSheet, () => lastSheet + union)
  .replace(importMap, '')
  .replace(
    firstSheet,
    () =>
      firstGround() +
      importMap +
      startLinks(files) +
      launchLinks() +
      firstSheet,
  )
  .replace(outlinePlace, (_, open: string, close: string) => {
    return open + outline + close
  })

writeFileSync(SHELL, withScriptPolicy(fixed))
console.log(
  `[shell] replaced ${preloads} baked modulepreload links by ${files.everyone.length} for everyone and ${files.phone.length} for a phone, linked ${styleChunks.length} additional style chunks, drew the outline (${Math.round(outline.length / 1024)} KB)`,
)
