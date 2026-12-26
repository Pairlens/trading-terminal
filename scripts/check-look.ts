// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Keeps the look in one piece.
 *
 *   bun run check-look              the whole repo
 *   bun run check-look <files...>   only these
 *
 * Every rule here is something the terminal looked like before December 2026
 * and no longer does. None of it breaks a build when it comes back: a class
 * that names a colour we do not have draws nothing, and one that names
 * Tailwind's own colours draws the same amber in all 18 themes. So CI and the
 * pre-push hook run this next to the linter. It is not a turbo task, because
 * turbo caches per package and these rules read across all of them.
 *
 * What the look IS lives in packages/design-system/docs/. When a line really
 * does need what a rule refuses, say why right above it (or on it):
 *
 *   look-ok: the fade at the edge of the list
 */
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import ts from 'typescript'

const ROOT = path.resolve(import.meta.dir, '..')
const BUNDLE = 'apps/terminal/public/_sdk/pairlens-ui.js'
const COMPONENTS = 'packages/ui/src/components/ui/'

export type Finding = {
  file: string
  line: number
  found: string
  instead: string
}

type Rule = { pattern: RegExp; instead: string }

const HUES =
  'slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose'
const PAINTS =
  'bg|text|border(?:-[trblxyse])?|ring(?:-offset)?|fill|stroke|from|via|to|outline|decoration|shadow|accent|caret|divide|placeholder'

/** Read in every source file, the site included. */
const RULES: Array<Rule> = [
  {
    pattern: new RegExp(`\\b(?:${PAINTS})-(?:${HUES})-\\d{2,3}\\b`),
    instead:
      'a name from the design system. Tailwind’s own colours ignore the 18 themes: text-up and text-down for money, text-caution for a warning, --asset-* for a market, bg-field-* for the brand',
  },
  {
    pattern:
      /--(?:sidebar|orb|magic|noise)(?:-[\w-]+)?\b|\b(?:bg|text|border|ring)-sidebar\b/,
    instead:
      'the surfaces of tokens.css (--card, --well, --raised, --float). These names are gone and draw nothing',
  },
  {
    pattern:
      /\bfont-serif\b|Mozilla (?:Text|Headline)|Playfair|\bGeist\b|\bRaleway\b/,
    instead:
      'font-display for a heading or one big number, font-sans for the rest',
  },
  {
    pattern: /\b(?:ai-orb|AiOrb|shimmering-text|hover-lift|elevated-panel)\b/,
    instead: 'AssistantMark for the assistant, and no lift on hover',
  },
  {
    pattern: /\bbg-(?:muted|accent|secondary)\/\d/,
    instead:
      'bg-well for a surface inside a card, bg-raised for a chosen or hovered one. At half strength they vanish in most dark themes',
  },
  {
    pattern: /\bbackdrop-(?:blur|filter|saturate)\b|\bbackdropFilter\b/,
    instead: 'a solid bg-float. There is no glass',
  },
  {
    pattern:
      /\buppercase\b[^'"`]*\btracking-(?:wide|\[0?\.\d)|\btracking-(?:wide|\[0?\.\d)[^'"`]*\buppercase\b/,
    instead:
      'a plain sentence, or nothing. Small spaced capitals above a heading are the old look',
  },
  {
    pattern:
      /shadow-\[(?:inset_)?0_0_(?!0[_\]p])[\d.]+px|box-?shadow:\s*[`'"]?0 0 (?!0\b)[\d.]+px|drop-shadow(?:-\[|\()0[_ ]0[_ ](?!0\b)[\d.]+px/i,
    instead:
      'nothing. Nothing glows, and only menus, popovers and dialogs carry a shadow',
  },
  {
    pattern:
      /from ['"](?:sonner|vaul|cmdk|embla-carousel-react|react-day-picker)['"]/,
    instead:
      'what replaced it: lib/messages for a toast, the phone’s stage for a sheet, components/omni-search for a finder',
  },
]

/** The product only. The site draws a picture with one here and there. */
const PRODUCT_RULES: Array<Rule> = [
  {
    pattern:
      /\bbg-(?:gradient|linear|radial|conic)-|(?<!mask-image:\s*|mask-image:)(?:linear|radial|conic)-gradient\(/,
    instead: 'one flat colour',
  },
]

/**
 * Where colours are decided. A colour written by hand anywhere else has to be
 * one of these, for the places that cannot read a CSS name (a canvas, a page
 * with no build step).
 */
const COLOUR_SOURCES = [
  'packages/design-system/src/styles/tokens.css',
  'packages/ui/src/styles.css',
  'apps/terminal/src/hooks/use-chart-theme.ts',
  'apps/terminal/src/lib/indicators/indicator-hues.ts',
]

/** Files with colours of their own, and whose they are. */
const OWN_COLOURS: Array<[prefix: string, whose: string]> = [
  ['apps/terminal/src/components/plugins/plugin-brand.ts', 'other companies'],
  ['apps/terminal/src/components/accounts/venue-art.ts', 'other companies'],
  [
    'apps/terminal/src/components/feedback/desktop-scenes.css',
    'a drawn computer',
  ],
  [
    'apps/terminal/src/components/onboarding/spotlight/spotlight.css',
    'the drawings of the tour',
  ],
  [
    'packages/design-system/src/styles/components/',
    'keys and foil, drawn once here',
  ],
  ['apps/marketing/src/components/charts/', 'charts dressed up as samples'],
  ['apps/marketing/src/components/plugins/themes.ts', 'the 18 themes'],
  ['apps/marketing/src/styles/pages/wardrobe.css', 'a slider over every hue'],
  ['examples/', 'a plugin’s own'],
]

const COLOUR_ROOTS =
  /^(?:apps\/terminal\/(?:src|public)|apps\/marketing\/src|packages\/(?:ui|design-system)\/src|examples)\//
const PRODUCT_ROOTS =
  /^(?:apps\/terminal\/(?:src|public)|packages\/(?:ui|plugin-ui)\/src)\//

const READ = /\.(?:tsx?|css|astro|html)$/
const SKIP: Array<RegExp> = [
  // Tests write the old names down on purpose.
  /(?:^|\/)__tests__\/|\.test\.tsx?$/,
  /\.gen\.ts$/,
  /^apps\/terminal\/public\/_(?:sdk|pyodide)\//,
  // Somebody else's work, with a look of its own.
  /^apps\/registry\/community\//,
  /^\.(?:agents|claude|cursor)\//,
  /^patches\//,
  /^scripts\/check-look\.ts$/,
]

export function isChecked(file: string): boolean {
  return READ.test(file) && !SKIP.some((skip) => skip.test(file))
}

/** The file with its comments blanked out, so every line keeps its number. */
export function withoutComments(source: string): string {
  const blank = (text: string) => text.replace(/[^\n]/g, ' ')
  return source
    .replace(/\/\*[\s\S]*?\*\/|<!--[\s\S]*?-->/g, blank)
    .replace(/(^|\s)\/\/.*$/gm, blank)
}

const COLOUR =
  /(?<![\w&/]|url\()#(?:[\da-f]{8}|[\da-f]{6}|[\da-f]{3,4})(?![\w-])|\b(?:rgba?|hsla?|oklch|oklab)\(\s*[\d.][^)]*\)/gi

/** One spelling per colour. How see-through it is does not make it another. */
export function colourKey(written: string): string {
  const text = written.toLowerCase().replace(/[\s,]+/g, ' ')
  if (text.startsWith('#')) {
    const digits = text.slice(1)
    const long =
      digits.length < 6
        ? digits.replace(/./g, (digit) => digit + digit)
        : digits
    return long.slice(0, 6)
  }
  const [name, ...parts] = text.split(/[( /)]+/).filter(Boolean)
  const three = parts.slice(0, 3)
  if (name.startsWith('rgb')) {
    return three
      .map((part) => Number(part).toString(16).padStart(2, '0'))
      .join('')
  }
  return `${name.replace(/a$/, '')} ${three.join(' ')}`
}

export function coloursIn(source: string): Set<string> {
  return new Set(
    Array.from(withoutComments(source).matchAll(COLOUR), ([written]) =>
      colourKey(written),
    ),
  )
}

/** Black and white are nobody's. */
const EVERYBODYS = ['000000', 'ffffff', 'hsl 0 0% 0%', 'hsl 0 0% 100%']

export function checkFile(
  file: string,
  source: string,
  known: ReadonlySet<string>,
): Array<Finding> {
  const findings: Array<Finding> = []
  const raw = source.split('\n')
  const lines = withoutComments(source).split('\n')
  const rules = PRODUCT_ROOTS.test(file) ? [...RULES, ...PRODUCT_RULES] : RULES
  const ownColours =
    !COLOUR_ROOTS.test(file) ||
    COLOUR_SOURCES.includes(file) ||
    OWN_COLOURS.some(([prefix]) => file.startsWith(prefix))

  lines.forEach((text, index) => {
    if (`${raw[index - 1] ?? ''}\n${raw[index]}`.includes('look-ok:')) return
    const add = (found: string, instead: string) =>
      findings.push({ file, line: index + 1, found: found.trim(), instead })

    for (const { pattern, instead } of rules) {
      const match = pattern.exec(text)
      if (match) add(match[0], instead)
    }
    if (ownColours) return
    for (const [written] of text.matchAll(COLOUR)) {
      if (!known.has(colourKey(written))) {
        add(
          written,
          `a colour of ${COLOUR_SOURCES[0]}, by its name where a name can be read`,
        )
      }
    }
  })
  return findings
}

/** A shadcn component nobody draws is where an old look waits to be copied. */
export function unusedComponents(
  files: ReadonlyMap<string, string>,
): Array<string> {
  const names = Array.from(files.keys())
    .filter((file) => file.startsWith(COMPONENTS))
    .map((file) => path.basename(file, '.tsx'))
  return names.filter((name) => {
    const imported = new RegExp(`['"][^'"]*/ui/${name}['"]|['"]\\./${name}['"]`)
    return !Array.from(files).some(
      ([file, source]) =>
        file !== `${COMPONENTS}${name}.tsx` &&
        file !== 'packages/ui/src/index.ts' &&
        imported.test(source),
    )
  })
}

/** What is written between quotes in a file: the class lists, among others. */
export function textsIn(source: string): Set<string> {
  const texts = new Set<string>()
  const visit = (node: ts.Node) => {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) return
    if (ts.isStringLiteralLike(node)) texts.add(node.text)
    ts.forEachChild(node, visit)
  }
  visit(
    ts.createSourceFile(
      'source.tsx',
      source,
      ts.ScriptTarget.Latest,
      true,
      ts.ScriptKind.TSX,
    ),
  )
  return texts
}

/**
 * Plugins get their buttons and dialogs from a bundle that is committed, so it
 * can fall behind the components it was made from. Built again here, and every
 * class list the components bring to the new one has to be in the old one. Not
 * compared byte by byte: those change with every version of Bun.
 */
function bundleFindings(files: ReadonlyMap<string, string>): Array<Finding> {
  const out = mkdtempSync(path.join(tmpdir(), 'pairlens-look-'))
  const fresh = path.join(out, 'pairlens-ui.js')
  try {
    const { scripts } = JSON.parse(
      readFileSync(path.join(ROOT, 'packages/ui/package.json'), 'utf8'),
    ) as { scripts: Record<string, string> }
    const args = scripts['build:plugin-surface']
      .split(' ')
      .map((arg) => arg.replaceAll("'", ''))
      .slice(1)
    args[args.indexOf('--outfile') + 1] = fresh
    const built = spawnSync(process.execPath, args, {
      cwd: path.join(ROOT, 'packages/ui'),
      encoding: 'utf8',
    })
    if (built.status !== 0) throw new Error(built.stderr)
    const now = textsIn(readFileSync(fresh, 'utf8'))
    const shipped = textsIn(readFileSync(path.join(ROOT, BUNDLE), 'utf8'))
    const ours = Array.from(files)
      .filter(([file]) => file.startsWith(COMPONENTS))
      .flatMap(([, source]) => Array.from(textsIn(source)))
    const missing = ours.find((text) => now.has(text) && !shipped.has(text))
    if (missing === undefined) return []
    return [
      {
        file: BUNDLE,
        line: 1,
        found: `made before a change in packages/ui (it lacks "${missing.slice(0, 60)}")`,
        instead: '`cd packages/ui && bun run build:plugin-surface`',
      },
    ]
  } finally {
    rmSync(out, { recursive: true, force: true })
  }
}

function repoFiles(): Array<string> {
  const listed = spawnSync(
    'git',
    ['ls-files', '--cached', '--others', '--exclude-standard'],
    { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
  )
  if (listed.status !== 0) throw new Error('git ls-files failed')
  return listed.stdout.split('\n').filter(Boolean)
}

export function knownColours(read: (file: string) => string): Set<string> {
  return new Set([
    ...EVERYBODYS,
    ...COLOUR_SOURCES.flatMap((file) => Array.from(coloursIn(read(file)))),
  ])
}

function main(asked: Array<string>): number {
  const read = (file: string) => readFileSync(path.join(ROOT, file), 'utf8')
  const every = asked.length === 0
  const names = every
    ? repoFiles()
    : asked.map((file) => path.relative(ROOT, path.resolve(file)))
  const files = new Map(
    names
      .filter((file) => isChecked(file) && existsSync(path.join(ROOT, file)))
      .map((file) => [file, read(file)]),
  )
  const known = knownColours(read)
  const findings = Array.from(files).flatMap(([file, source]) =>
    checkFile(file, source, known),
  )
  if (every) {
    for (const name of unusedComponents(files)) {
      findings.push({
        file: `${COMPONENTS}${name}.tsx`,
        line: 1,
        found: 'a component nothing uses',
        instead:
          'no file. `bunx shadcn add` brings it back the day it is needed',
      })
    }
    findings.push(...bundleFindings(files))
  }

  if (findings.length === 0) {
    console.log(`[check-look] ok (${files.size} files checked)`)
    return 0
  }
  console.error(`[check-look] ${findings.length} place(s) in the old look:\n`)
  for (const { file, line, found, instead } of findings) {
    console.error(`  ${file}:${line}\n    ${found}\n    Use ${instead}.\n`)
  }
  console.error(
    'The rules are in packages/design-system/docs/. If a line has a good reason,\nwrite `look-ok: <the reason>` in a comment right above it.',
  )
  return 1
}

if (import.meta.main) process.exit(main(process.argv.slice(2)))
