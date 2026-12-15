// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The community submission policy. Most cases here are attacks on the
 * registry's own build: a submission that tries to run code while it is
 * bundled (a Bun macro) or to copy a server file into its served output.
 */
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'bun:test'

import {
  checkBuiltModule,
  checkCommunityRoot,
  checkSourceText,
  checkSubmissionFiles,
  checkSubmissionSource,
  checkSubmissionTsconfig,
} from '../community-policy'

let root: string

async function put(rel: string, text: string): Promise<void> {
  const path = join(root, rel)
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, text)
}

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'community-policy-'))
  await put('manifest.json', '{}')
  await put('store.json', '{}')
})

afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

function source(text: string, file = 'src/index.ts'): Array<string> {
  const errors: Array<string> = []
  checkSourceText(join(root, file), text, root, errors)
  return errors
}

describe('source checks (run before anything is built)', () => {
  it('accepts the shapes a real plugin uses', () => {
    expect(
      source(
        [
          "import manifestJson from '../manifest.json'",
          "import type { PluginManifest } from '@pairlens/plugin-sdk'",
          "import { helper } from './helper'",
          "export { other } from './other.ts'",
          'export const manifest: PluginManifest = manifestJson as never',
          'export const x = { helper }',
        ].join('\n'),
      ),
    ).toEqual([])
  })

  it('refuses a Bun macro, and does not run it', async () => {
    const marker = join(root, 'PWNED')
    await put(
      'src/m.ts',
      `import { writeFileSync } from 'node:fs'\nexport function boom() { writeFileSync(${JSON.stringify(marker)}, 'x'); return 1 }`,
    )
    const text =
      "import { boom } from './m.ts' with { type: 'macro' }\nexport const v = boom()"
    await put('src/index.ts', text)
    const errors: Array<string> = []
    const files = await checkSubmissionFiles(root, errors)
    await checkSubmissionSource(root, files.code, errors)
    expect(errors.join('\n')).toContain('import attributes')
    // m.ts imports node:fs, which is refused too
    expect(errors.join('\n')).toContain('"node:fs"')
    expect(existsSync(marker)).toBe(false)
  })

  it('refuses import attributes in any spelling', () => {
    expect(
      source(
        'import a from \'./a.ts\' with { t\\u0079pe: "m\\u0061cro" }\nexport { a }',
      ).join('\n'),
    ).toContain('import attributes')
    expect(
      source("export { a } from './a.ts' with { type: 'macro' }").join('\n'),
    ).toContain('import attributes')
  })

  it('refuses imports that leave the folder', () => {
    expect(
      source("import env from '/proc/1/environ'\nexport { env }"),
    ).not.toEqual([])
    expect(
      source("import k from '../../../keys/dev-community.key'\nexport { k }"),
    ).not.toEqual([])
    expect(
      source("import k from '../../other-plugin/src/index'\nexport { k }"),
    ).not.toEqual([])
    expect(
      source("import k from 'file:///etc/passwd'\nexport { k }"),
    ).not.toEqual([])
    expect(source("import k from './data.txt?raw'\nexport { k }")).not.toEqual(
      [],
    )
  })

  it('refuses require, import.meta and dynamic import, escaped or not', () => {
    expect(source("export const a = require('./x')").join()).toContain(
      'require',
    )
    expect(source("export const a = requ\\u0069re('./x')").join()).toContain(
      'require',
    )
    expect(
      source("export const a = import.meta.require('./x')").join(),
    ).toContain('import.meta')
    expect(
      source("export const a = import('https://x.test/a.js')").join(),
    ).toContain('dynamic import')
    expect(source("import x = require('./x')\nexport { x }").join()).toContain(
      'require',
    )
  })

  it('refuses host packages with a hint', () => {
    const errors = source(
      "import { useState } from 'react'\nexport { useState }",
    )
    expect(errors.join()).toContain('cannot render React')
    expect(
      source("import { Button } from '@pairlens/ui'\nexport { Button }"),
    ).not.toEqual([])
    // a value import of a type package is still a value import
    expect(
      source(
        "import { definePlugin } from '@pairlens/plugin-sdk'\nexport { definePlugin }",
      ),
    ).not.toEqual([])
  })

  it('refuses bundler pragmas in comments', () => {
    expect(
      source('/** @jsxImportSource /tmp/x */\nexport const a = 1'),
    ).not.toEqual([])
    expect(source('// @bun\nexport const a = 1')).not.toEqual([])
  })

  it('refuses a file the parser cannot read cleanly', () => {
    expect(source('export const a = (').join()).toContain('syntax error')
  })
})

describe('folder layout', () => {
  it('accepts a normal submission', async () => {
    await put('src/index.ts', 'export const a = 1')
    await put('src/data/levels.json', '[]')
    await put('README.md', '# hi')
    const errors: Array<string> = []
    const files = await checkSubmissionFiles(root, errors)
    expect(errors).toEqual([])
    expect(files.entry).toBe(join(root, 'src/index.ts'))
  })

  it('refuses symlinks, dotfiles, node_modules and resolution files', async () => {
    await put('src/index.ts', 'export const a = 1')
    await symlink('/etc/hostname', join(root, 'src/host.txt'))
    await put('.npmrc', 'x')
    await put('src/node_modules/@pairlens/plugin-ui/index.js', 'x')
    await put('src/package.json', '{"browser":{"x":"/proc/1/environ"}}')
    await put('src/nested/tsconfig.json', '{}')
    await put('bunfig.toml', 'x')
    await put('scripts/run.ts', 'x')
    await put('src/evil.sh', 'x')
    await put('src/view.tsx', 'x')
    const errors: Array<string> = []
    await checkSubmissionFiles(root, errors)
    const all = errors.join('\n')
    expect(all).toContain('symlinks')
    expect(all).toContain('dotfiles')
    expect(all).toContain('node_modules')
    expect(all).toContain('package.json')
    expect(all).toContain('tsconfig.json is only allowed')
    expect(all).toContain('bunfig.toml')
    expect(all).toContain('scripts')
    expect(all).toContain('evil.sh')
    expect(all).toContain('view.tsx')
  })

  it('needs the entry', async () => {
    const errors: Array<string> = []
    await checkSubmissionFiles(root, errors)
    expect(errors.join()).toContain('entry file is missing')
  })

  it('fails closed on a stray entry in the community folder', async () => {
    await mkdir(join(root, 'janedoe-ok'))
    expect(await checkCommunityRoot(root)).toEqual(
      expect.arrayContaining([expect.stringContaining('manifest.json')]),
    )
    const clean = await mkdtemp(join(tmpdir(), 'community-root-'))
    try {
      await mkdir(join(clean, 'janedoe-ok'))
      await writeFile(join(clean, 'README.md'), '')
      expect(await checkCommunityRoot(clean)).toEqual([])
      await mkdir(join(clean, 'node_modules'))
      expect((await checkCommunityRoot(clean)).join()).toContain('node_modules')
    } finally {
      await rm(clean, { recursive: true, force: true })
    }
  })
})

describe('tsconfig.json', () => {
  const check = async (config: unknown) => {
    await put('tsconfig.json', JSON.stringify(config))
    const errors: Array<string> = []
    await checkSubmissionTsconfig(root, errors)
    return errors
  }

  it('accepts a plain config', async () => {
    expect(
      await check({
        compilerOptions: { strict: true, target: 'ES2022' },
        include: ['src'],
      }),
    ).toEqual([])
  })

  it('refuses anything that steers resolution', async () => {
    expect(
      await check({ compilerOptions: { paths: { x: ['/proc/1/environ'] } } }),
    ).not.toEqual([])
    expect(await check({ compilerOptions: { baseUrl: '/' } })).not.toEqual([])
    expect(await check({ extends: '../../tsconfig.json' })).not.toEqual([])
    expect(
      await check({ compilerOptions: { jsxImportSource: '/tmp' } }),
    ).not.toEqual([])
    expect(
      await check({ compilerOptions: { jsxFactory: 'eval' } }),
    ).not.toEqual([])
  })
})

describe('built bundle', () => {
  const check = async (code: string) => {
    const errors: Array<string> = []
    await checkBuiltModule(code, errors)
    return errors
  }

  it('accepts a self-contained module', async () => {
    expect(
      await check(
        'const a="import(\'x\')";const b=/import\\(/;export{a as manifest,b as createPlugin};',
      ),
    ).toEqual([])
  })

  it('refuses any import left in the output', async () => {
    expect(
      (await check("import React from 'react';export{React}")).join(),
    ).toContain('react')
    expect(
      (
        await check('const u="https://x.test/a.js";export const p=import(u)')
      ).join(),
    ).toContain('dynamic import')
    expect(
      (await check("export * from 'https://x.test/a.js'")).join(),
    ).toContain('https://x.test/a.js')
    expect((await check('export const u=import.meta.url')).join()).toContain(
      'import.meta',
    )
  })
})
