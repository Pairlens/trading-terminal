// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
//
// How the browser build is cut into files.
//
// Left alone, the bundler makes one file per set of pages that share a module.
// With a few hundred lazy screens that came to 486 files before a phone could
// show its first one, asked for in eight rounds, and Vite's own preloading of
// them cost half a second of a slow phone by itself. So what everybody needs
// at the start is put together here, in a handful of files, and everything
// else is still cut the way the bundler does it.
//
// Two things must stay true, whatever is added:
//
// - Nobody downloads more than before. Each group holds only modules that are
//   needed together: the entry's (every page loads those), the terminal's that
//   no page outside the terminal uses, the phone's own. A group for a page
//   that others share modules with is a trap: whoever needs one small module
//   of it fetches all of it. The desktop's shell did that to the onboarding.
// - No file may need one that needs it. Two files that import each other run in
//   an order nobody wrote, and the page dies on a value that is not there yet.
//   Merging by size (`entriesAwareMergeThreshold`) did exactly that. Each group
//   here only ever needs the ones above it, because it takes in everything its
//   modules import unless a group above has it. The plugin below fails the
//   build when that stops being true.
//
// The libraries stand apart from our own code, because they change with an
// update and not with every deploy: their file keeps its name, and stays in
// the browser's cache.
//
// Which of them the first screen needs is written down as well, for
// `fix-spa-shell.ts`: the page can then ask for all of them at once, instead of
// finding out one round at a time.
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { normalizePath } from 'vite'
import type { Plugin } from 'vite'

type ModuleInfo = {
  importedIds: ReadonlyArray<string>
}
type Bundle = Record<
  string,
  {
    type: string
    fileName: string
    isEntry?: boolean
    imports?: Array<string>
    moduleIds?: Array<string>
  }
>
/** The files a start asks for ahead, by who needs them. */
export type StartFiles = {
  everyone: Array<string>
  phone: Array<string>
  /** The words of the terminal, one file per language. */
  languages: Record<string, string>
}
type Context = { getModuleInfo: (id: string) => ModuleInfo | null }

/** Written the way Vite names a module: with `/`, on Windows too. */
const inSrc = (path: string) =>
  normalizePath(join(import.meta.dirname, '..', 'src', path))
export const START_FILES = join(
  import.meta.dirname,
  '..',
  'dist/start-files.json',
)
/** A route's own code, which the router splits off from its address. */
const page = (route: string) => inSrc(`routes/${route}.tsx?tsr-split=component`)

const TERMINAL = [page('_terminal')]
/** The shell, and the page the app opens on. */
const PHONE = [
  inSrc('mobile/mobile-terminal-root.tsx'),
  inSrc('mobile/panels/discover-panel.tsx'),
]
/** Pages of their own, next to the terminal and not in it. */
const OTHER_PAGES = [
  page('onboarding'),
  page('sign-in'),
  page('checkout.success'),
  page('connect.openrouter'),
]

/**
 * After what the entry needs, in the order they build on each other. The first
 * one that knows a module has it, so `pages` is what the terminal shares with
 * the pages beside it, and `screens` what the phone shares with a computer.
 */
const PARTS = ['pages', 'terminal', 'screens', 'phone'] as const

/** What the entry needs and changes less often than the app. A `\0` is a helper. */
const APART = [
  { name: 'libraries', inside: /^\0|[\\/]node_modules[\\/]/ },
  { name: 'packages', inside: /^\0|[\\/]node_modules[\\/]|[\\/]packages[\\/]/ },
]

/** One icon per file, and only the ones in use: a walk along imports meets all. */
const ICONS = /\/lucide-react\//

/** Everything these modules cannot run without. */
function withImports(from: Array<string>, context: Context): Set<string> {
  const seen = new Set<string>()
  const waiting = [...from]
  for (let id = waiting.pop(); id !== undefined; id = waiting.pop()) {
    if (seen.has(id)) continue
    seen.add(id)
    waiting.push(...(context.getModuleInfo(id)?.importedIds ?? []))
  }
  return seen
}

export function clientChunks() {
  let parts: Record<(typeof PARTS)[number], Set<string>> | null = null

  const partsOf = (context: Context) => {
    if (parts) return parts
    for (const id of [...TERMINAL, ...PHONE, ...OTHER_PAGES]) {
      if (!context.getModuleInfo(id)) {
        throw new Error(`[chunks] ${id} is not in the build any more`)
      }
    }
    const beside = withImports(OTHER_PAGES, context)
    const terminal = withImports(TERMINAL, context)
    const phone = withImports(PHONE, context)
    return (parts = {
      pages: new Set([...terminal].filter((id) => beside.has(id))),
      terminal,
      screens: new Set([...phone].filter((id) => !isPhone(id))),
      phone,
    })
  }

  const plugin: Plugin = {
    name: 'pairlens:client-chunks',
    apply: 'build',
    applyToEnvironment: (env) => env.name === 'client',
    generateBundle(_options, bundle) {
      const cycle = findCycle(bundle)
      if (cycle) {
        this.error(
          `Files of the client build import each other, so nobody can say which runs first: ${cycle.join(' → ')}`,
        )
      }
      mkdirSync(dirname(START_FILES), { recursive: true })
      writeFileSync(START_FILES, JSON.stringify(startFiles(bundle), null, 1))
    },
  }

  const groups = [
    ...APART.map(({ name, inside }) => {
      const stands = standsOn(inside)
      return {
        debugName: name,
        name: (id: string, context: Context) =>
          stands(id, context) ? name : null,
        tags: ['$initial' as const],
      }
    }),
    { name: 'start', tags: ['$initial' as const] },
    ...PARTS.map((part) => ({
      debugName: part,
      name: (id: string, context: Context) =>
        !ICONS.test(id) && partsOf(context)[part].has(id) ? part : null,
    })),
  ]

  return { plugin, groups }
}

/**
 * Whether a module and everything under it is one of these. Being a library is
 * not enough: the framework's own entry is one, and it imports the whole app.
 */
function standsOn(inside: RegExp) {
  const known = new Map<string, boolean>()
  return (id: string, context: Context): boolean => {
    const before = known.get(id)
    if (before !== undefined) return before
    const under = withImports([id], context)
    const stands = [...under].every((it) => inside.test(it))
    if (stands) for (const it of under) known.set(it, true)
    known.set(id, stands)
    return stands
  }
}

const isPhone = (id: string) => /\/src\/mobile\//.test(id)

const CATALOG = /\/src\/locales\/([^/]+)\/translation\.json$/

/** What the first screen cannot be drawn without, in the order it is run. */
function startFiles(bundle: Bundle): StartFiles {
  const files = Object.values(bundle).filter((file) => file.type === 'chunk')
  const holding = (id: string) => {
    const file = files.find((it) => it.moduleIds?.includes(id))
    if (!file) throw new Error(`[chunks] no file has ${id}`)
    return file.fileName
  }
  const withFiles = (from: Array<string>, seen: Set<string>) => {
    const found: Array<string> = []
    const visit = (name: string) => {
      if (seen.has(name)) return
      seen.add(name)
      for (const next of bundle[name]?.imports ?? []) visit(next)
      found.push(name)
    }
    from.forEach(visit)
    return found
  }
  const seen = new Set<string>()
  const languages: Record<string, string> = {}
  for (const file of files) {
    const language = file.moduleIds
      ?.map((id) => CATALOG.exec(id)?.[1])
      .find(Boolean)
    if (language) languages[language] = file.fileName
  }
  return {
    everyone: withFiles(
      files.filter((file) => file.isEntry).map((file) => file.fileName),
      seen,
    ),
    phone: withFiles([...TERMINAL, ...PHONE].map(holding), seen),
    languages,
  }
}

/** The files of the first circle of imports there is, if there is one. */
function findCycle(bundle: Bundle): Array<string> | null {
  const done = new Set<string>()
  const path: Array<string> = []
  const visit = (file: string): Array<string> | null => {
    if (done.has(file)) return null
    const at = path.indexOf(file)
    if (at >= 0) return [...path.slice(at), file]
    path.push(file)
    for (const next of bundle[file]?.imports ?? []) {
      const cycle = visit(next)
      if (cycle) return cycle
    }
    path.pop()
    done.add(file)
    return null
  }
  for (const file of Object.keys(bundle)) {
    const cycle = visit(file)
    if (cycle) return cycle
  }
  return null
}
