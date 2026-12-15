// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What a community submission may contain, what its source may import, and
 * what the built bundle may still reference.
 *
 * Two places run untrusted community code, and this file guards both.
 *
 * 1. The registry itself, at build time. `bun build` is not inert: an import
 *    marked `with { type: 'macro' }` RUNS the imported function on the
 *    machine doing the build, with that process's environment (the signing
 *    keys) in reach. A file loader import can also copy any readable path,
 *    `/proc/<pid>/environ` included, into the served output. So nothing is
 *    built until the source passes a parse with the TypeScript compiler (a
 *    parser that executes nothing): no import attributes at all, no
 *    `require`, no `import.meta`, no dynamic `import()`, and every import
 *    either relative and inside the submission folder or type-only. The
 *    folder itself may only hold a short list of file kinds: no symlinks, no
 *    `package.json` or nested `tsconfig.json` whose fields would steer
 *    resolution, no dotfiles, no `node_modules`.
 *
 * 2. The user's terminal, at run time. The built bundle must be one module
 *    with no imports of any kind left in it, because a sandboxed plugin that
 *    can `import()` a URL loads code nobody reviewed, and module loading does
 *    not go through the worker's network allowlist.
 */
import { lstat, readFile, readdir } from 'node:fs/promises'
import { dirname, extname, join, relative, resolve, sep } from 'node:path'
import { init as initLexer, parse as lexModule } from 'es-module-lexer'
import ts from 'typescript'

// ── Folder layout ───────────────────────────────────────────────────

/** Files allowed at the top of a submission folder. */
const ROOT_FILES = new Set([
  'manifest.json',
  'store.json',
  'tsconfig.json',
  'README.md',
  'LICENSE',
  'LICENSE.md',
])

/** The one directory allowed at the top of a submission folder. */
const SOURCE_DIR = 'src'

/** Extensions allowed under `src/`. */
const SOURCE_EXTENSIONS = new Set(['.ts', '.json', '.md', '.txt'])

/** File names that steer module resolution, refused wherever they appear. */
const RESOLUTION_FILES = new Set([
  'package.json',
  'tsconfig.json',
  'jsconfig.json',
  'bunfig.toml',
])

const MAX_FILES = 200
const MAX_DEPTH = 8
const MAX_TOTAL_BYTES = 2 * 1024 * 1024

/** A submission folder name, which is also the plugin id. */
export const SUBMISSION_DIR_RE = /^[a-z0-9][a-z0-9-]*$/

/**
 * Check the community directory itself. Anything that is not a submission
 * folder or the README is refused, and the caller builds nothing at all:
 * a stray `community/node_modules` or `community/bunfig.toml` would steer
 * resolution for EVERY submission, so this fails closed.
 */
export async function checkCommunityRoot(
  communityDir: string,
): Promise<Array<string>> {
  const errors: Array<string> = []
  let entries
  try {
    entries = await readdir(communityDir, { withFileTypes: true })
  } catch {
    return errors // no community/ dir: nothing to serve
  }
  for (const entry of entries) {
    if (entry.isFile() && entry.name === 'README.md') continue
    if (entry.isDirectory() && SUBMISSION_DIR_RE.test(entry.name)) continue
    errors.push(
      `community/${entry.name} is not allowed here (only submission folders named like "<githubUser>-<name>" and README.md)`,
    )
  }
  return errors
}

export type SubmissionFiles = {
  /** Source files to parse, absolute paths. */
  code: Array<string>
  /** The entry, `src/index.ts`, absolute. */
  entry: string | null
}

/** Walk a submission folder and check what it holds. */
export async function checkSubmissionFiles(
  root: string,
  errors: Array<string>,
): Promise<SubmissionFiles> {
  const code: Array<string> = []
  let files = 0
  let bytes = 0

  const walk = async (dir: string, depth: number): Promise<void> => {
    if (depth > MAX_DEPTH) {
      errors.push(`${relative(root, dir)}: folders nest too deep`)
      return
    }
    const entries = await readdir(dir, { withFileTypes: true })
    for (const entry of entries) {
      const path = join(dir, entry.name)
      const rel = relative(root, path)
      const atRoot = depth === 0
      const info = await lstat(path)
      if (info.isSymbolicLink()) {
        errors.push(`${rel}: symlinks are not allowed`)
        continue
      }
      if (entry.name.startsWith('.')) {
        errors.push(`${rel}: dotfiles are not allowed`)
        continue
      }
      if (info.isDirectory()) {
        if (entry.name === 'node_modules') {
          errors.push(`${rel}: node_modules is not allowed`)
          continue
        }
        if (atRoot && entry.name !== SOURCE_DIR) {
          errors.push(`${rel}: only a "src" folder is allowed at the top`)
          continue
        }
        await walk(path, depth + 1)
        continue
      }
      if (!info.isFile()) {
        errors.push(`${rel}: only regular files are allowed`)
        continue
      }
      files += 1
      bytes += info.size
      if (atRoot) {
        if (!ROOT_FILES.has(entry.name)) {
          errors.push(
            `${rel}: not allowed at the top (allowed: ${[...ROOT_FILES].join(', ')}, src/)`,
          )
        }
        continue
      }
      if (RESOLUTION_FILES.has(entry.name)) {
        errors.push(
          `${rel}: ${entry.name} is only allowed at the top of the folder`,
        )
        continue
      }
      const ext = extname(entry.name)
      if (!SOURCE_EXTENSIONS.has(ext)) {
        errors.push(
          `${rel}: file type not allowed in src/ (allowed: ${[...SOURCE_EXTENSIONS].join(', ')})`,
        )
        continue
      }
      if (ext === '.ts') code.push(path)
    }
  }

  try {
    await walk(root, 0)
  } catch (err) {
    errors.push(
      `could not read the submission folder: ${err instanceof Error ? err.message : String(err)}`,
    )
  }
  if (files > MAX_FILES) {
    errors.push(`too many files (${files}, at most ${MAX_FILES})`)
  }
  if (bytes > MAX_TOTAL_BYTES) {
    errors.push(
      `folder is too large (${bytes} bytes, at most ${MAX_TOTAL_BYTES})`,
    )
  }

  const entry = join(root, SOURCE_DIR, 'index.ts')
  if (!code.includes(entry)) {
    errors.push('src/index.ts entry file is missing')
    return { code, entry: null }
  }
  return { code, entry }
}

// ── tsconfig.json ───────────────────────────────────────────────────

/**
 * Compiler options a submission's tsconfig may set. Everything that steers
 * module resolution (`paths`, `baseUrl`, `rootDirs`, `extends`, ...) or names
 * a JSX factory or import source is refused: the bundler honors those, so they
 * would let a submission point an allowed import somewhere else.
 */
const TSCONFIG_COMPILER_OPTIONS = new Set([
  'target',
  'module',
  'moduleResolution',
  'lib',
  'types',
  'strict',
  'skipLibCheck',
  'noEmit',
  'resolveJsonModule',
  'esModuleInterop',
  'isolatedModules',
  'allowImportingTsExtensions',
  'forceConsistentCasingInFileNames',
  'noUnusedLocals',
  'noUnusedParameters',
  'noFallthroughCasesInSwitch',
  'noImplicitReturns',
  'noUncheckedIndexedAccess',
  'exactOptionalPropertyTypes',
])

export async function checkSubmissionTsconfig(
  root: string,
  errors: Array<string>,
): Promise<void> {
  const path = join(root, 'tsconfig.json')
  let text: string
  try {
    text = await readFile(path, 'utf8')
  } catch {
    return // optional
  }
  const parsed = ts.parseConfigFileTextToJson(path, text)
  if (parsed.error || typeof parsed.config !== 'object' || !parsed.config) {
    errors.push('tsconfig.json is not valid JSON')
    return
  }
  const config = parsed.config as Record<string, unknown>
  for (const key of Object.keys(config)) {
    if (!['compilerOptions', 'include', 'exclude'].includes(key)) {
      errors.push(`tsconfig.json: "${key}" is not allowed`)
    }
  }
  const options = config['compilerOptions']
  if (options === undefined) return
  if (typeof options !== 'object' || options === null) {
    errors.push('tsconfig.json: "compilerOptions" must be an object')
    return
  }
  for (const key of Object.keys(options)) {
    if (!TSCONFIG_COMPILER_OPTIONS.has(key)) {
      errors.push(`tsconfig.json: compilerOptions.${key} is not allowed`)
    }
  }
}

// ── Source ──────────────────────────────────────────────────────────

/**
 * Packages a community plugin may import values from. None yet: a community
 * plugin is its own source plus type-only imports.
 */
export const COMMUNITY_VALUE_PACKAGES: ReadonlyArray<string> = []

/** Type-only imports are erased before bundling; Pairlens types are fine. */
const TYPE_PACKAGE_RE = /^@pairlens\/[a-z0-9-]+(?:\/[a-z0-9-]+)*$/

const RELATIVE_EXTENSIONS = new Set(['', '.ts', '.js', '.json', '.txt'])

/** Suggestions for the imports authors reach for first. */
const IMPORT_HINTS: Record<string, string> = {
  react: 'community plugins run in a worker and cannot render React',
  '@pairlens/ui': 'host components are not importable from the sandbox',
  '@pairlens/plugin-sdk': 'use `import type` for SDK types',
}

function checkSpecifier(
  spec: string,
  file: string,
  root: string,
  typeOnly: boolean,
): string | null {
  if (/^[a-z][a-z0-9+.-]*:/i.test(spec)) {
    return `"${spec}": protocol imports (node:, file:, https:) are not allowed; the sandbox has no Node built-ins and no remote modules`
  }
  if (/[?#\\%:\0]/.test(spec)) {
    return `"${spec}": query strings and escapes are not allowed in imports`
  }
  if (spec.startsWith('./') || spec.startsWith('../')) {
    const target = resolve(dirname(file), spec)
    if (target !== root && !target.startsWith(root + sep)) {
      return `"${spec}": imports must stay inside the submission folder`
    }
    if (!RELATIVE_EXTENSIONS.has(extname(target))) {
      return `"${spec}": only .ts, .json and .txt files can be imported`
    }
    return null
  }
  if (typeOnly && TYPE_PACKAGE_RE.test(spec)) return null
  if (!typeOnly && COMMUNITY_VALUE_PACKAGES.includes(spec)) return null
  const hint = IMPORT_HINTS[spec]
  return `"${spec}" cannot be imported by a community plugin${hint ? ` (${hint})` : ''}`
}

/**
 * Parse one source file with the TypeScript compiler and check every way it
 * can reach another module. The parser executes nothing, which is the point:
 * this runs BEFORE `bun build`, whose macros would.
 */
export function checkSourceText(
  file: string,
  text: string,
  root: string,
  errors: Array<string>,
): void {
  const rel = relative(root, file)
  const source = ts.createSourceFile(
    file,
    text,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  )
  const report = (node: ts.Node, message: string) => {
    const { line } = source.getLineAndCharacterOfPosition(node.getStart())
    errors.push(`${rel}:${line + 1}: ${message}`)
  }

  // A file the parser could not read cleanly is a file two parsers may read
  // differently. Refuse it rather than guess which one the bundler will see.
  const diagnostics =
    (source as unknown as { parseDiagnostics?: ReadonlyArray<ts.Diagnostic> })
      .parseDiagnostics ?? []
  if (diagnostics.length > 0) {
    const first = diagnostics[0]
    errors.push(
      `${rel}: syntax error: ${ts.flattenDiagnosticMessageText(first.messageText, ' ')}`,
    )
    return
  }

  // Bundler directives that live in comments.
  if (/@jsx(?:ImportSource|Runtime|Frag)?\b/.test(text)) {
    errors.push(`${rel}: @jsx pragmas are not allowed`)
  }
  if (/\/\/\s*@bun\b/.test(text)) {
    errors.push(`${rel}: the // @bun pragma is not allowed`)
  }

  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node)) {
      if (node.attributes) {
        report(
          node,
          'import attributes (`with { ... }`) are not allowed; they can run code at build time',
        )
      }
      if (ts.isStringLiteral(node.moduleSpecifier)) {
        const problem = checkSpecifier(
          node.moduleSpecifier.text,
          file,
          root,
          node.importClause?.isTypeOnly === true,
        )
        if (problem) report(node, problem)
      }
    } else if (ts.isExportDeclaration(node) && node.moduleSpecifier) {
      if (node.attributes) {
        report(node, 'import attributes (`with { ... }`) are not allowed')
      }
      if (ts.isStringLiteral(node.moduleSpecifier)) {
        const problem = checkSpecifier(
          node.moduleSpecifier.text,
          file,
          root,
          node.isTypeOnly,
        )
        if (problem) report(node, problem)
      }
    } else if (
      ts.isImportEqualsDeclaration(node) &&
      ts.isExternalModuleReference(node.moduleReference)
    ) {
      report(node, '`import x = require(...)` is not allowed')
    } else if (
      ts.isCallExpression(node) &&
      node.expression.kind === ts.SyntaxKind.ImportKeyword
    ) {
      report(node, 'dynamic import() is not allowed; a plugin is one module')
    } else if (
      ts.isMetaProperty(node) &&
      node.keywordToken === ts.SyntaxKind.ImportKeyword
    ) {
      report(node, 'import.meta is not allowed')
    } else if (ts.isIdentifier(node) && node.text === 'require') {
      report(node, '`require` is not allowed; use an import')
    }
    ts.forEachChild(node, visit)
  }
  visit(source)
}

export async function checkSubmissionSource(
  root: string,
  files: ReadonlyArray<string>,
  errors: Array<string>,
): Promise<void> {
  for (const file of files) {
    checkSourceText(file, await readFile(file, 'utf8'), root, errors)
  }
}

// ── Built bundle ────────────────────────────────────────────────────

/**
 * Check the bytes the registry is about to sign. They must be one module
 * with no import of any kind: no static import, no `export ... from`, no
 * dynamic `import()`, no `import.meta`.
 */
export async function checkBuiltModule(
  code: string,
  errors: Array<string>,
): Promise<void> {
  await initLexer
  let imports
  try {
    ;[imports] = lexModule(code)
  } catch (err) {
    errors.push(
      `built bundle could not be scanned: ${err instanceof Error ? err.message : String(err)}`,
    )
    return
  }
  for (const imp of imports) {
    if (imp.d === -2) {
      errors.push('built bundle uses import.meta')
    } else if (imp.d > -1) {
      errors.push('built bundle contains a dynamic import()')
    } else {
      const name = imp.n ?? code.slice(imp.s, imp.e)
      const hint = IMPORT_HINTS[name]
      errors.push(
        `built bundle still imports "${name}" at run time${hint ? ` (${hint})` : ''}`,
      )
    }
  }
}
