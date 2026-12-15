#!/usr/bin/env bun
// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Validate (and build) community plugin submissions. Used by the
 * community-plugins CI workflow on PRs and runnable locally:
 *
 *   bun apps/registry/scripts/validate-community.ts              # all submissions
 *   bun apps/registry/scripts/validate-community.ts <dir> ...    # specific ones
 *   bun apps/registry/scripts/validate-community.ts --root-only  # folder only
 *
 * The community folder itself is checked on every run. CI passes the
 * submissions a PR changed, or --root-only when it changed none (a README
 * edit, a delisting), so it never re-validates other people's plugins
 * against the PR author's namespace.
 *
 * With PR_AUTHOR set (CI), additionally enforces that each validated plugin's
 * githubUser namespace is owned by the PR author. Maintainers may touch any
 * namespace; the "pairlens" namespace is maintainer-only.
 */
import {
  buildCommunityModule,
  listCommunityDirs,
  validateCommunityPlugin,
} from '../src/community'
import { checkCommunityRoot } from '../src/community-policy'

const MAINTAINERS = ['juanignaciomolina']
const RESERVED_NAMESPACES = ['pairlens']

const ROOT_ONLY = '--root-only'
const rootOnly = process.argv.includes(ROOT_ONLY)
const args = process.argv
  .slice(2)
  .filter((a) => a.length > 0 && a !== ROOT_ONLY)
const dirs = rootOnly ? [] : args.length > 0 ? args : await listCommunityDirs()
const prAuthor = process.env.PR_AUTHOR?.toLowerCase()

let failed = false

// The community folder itself, whatever the PR touched: a stray entry there
// (a node_modules, a bunfig.toml) would steer the build of every plugin.
const rootErrors = await checkCommunityRoot(
  new URL('../community/', import.meta.url).pathname,
)
if (rootErrors.length > 0) {
  failed = true
  console.error('✗ community/')
  for (const error of rootErrors) console.error(`    - ${error}`)
}

if (dirs.length === 0) {
  console.log(
    rootOnly
      ? 'No submissions to validate; checked the community folder only.'
      : 'No community plugin submissions to validate.',
  )
  process.exit(failed ? 1 : 0)
}

for (const dir of dirs) {
  const result = await validateCommunityPlugin(dir)
  const errors = [...result.errors]

  if (prAuthor && result.store) {
    const namespace = result.store.githubUser
    const isMaintainer = MAINTAINERS.includes(prAuthor)
    const owned = RESERVED_NAMESPACES.includes(namespace)
      ? isMaintainer
      : namespace === prAuthor || isMaintainer
    if (!owned) {
      errors.push(
        `namespace "${namespace}" is not owned by PR author "@${prAuthor}"`,
      )
    }
  }

  if (errors.length === 0) {
    try {
      const size = await buildCommunityModule({ ...result, errors })
      console.log(`✓ ${dir} — valid, built (${size} bytes)`)
      continue
    } catch (err) {
      errors.push(err instanceof Error ? err.message : String(err))
    }
  }

  failed = true
  console.error(`✗ ${dir}`)
  for (const error of errors) console.error(`    - ${error}`)
}

process.exit(failed ? 1 : 0)
