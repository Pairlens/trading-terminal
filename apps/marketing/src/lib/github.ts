// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// GitHub star counts for the top bar. Read from the GitHub API once per build
// (memoized per repository, so every page render shares one request) and baked
// into the static HTML. When GitHub does not answer the count is left out: a
// build never fails or hangs because of it, and the site never shows a number
// nobody measured.

import { SITE } from './site'

async function fetchStars(repo: string): Promise<number | undefined> {
  // "https://github.com/owner/repo" -> "owner/repo"
  const repoPath = new URL(repo).pathname.replace(/^\//, '')
  try {
    const token = process.env.GITHUB_TOKEN
    const res = await fetch(`https://api.github.com/repos/${repoPath}`, {
      headers: {
        Accept: 'application/vnd.github+json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      signal: AbortSignal.timeout(5000),
    })
    if (!res.ok) throw new Error(`GitHub API ${res.status}`)
    const data = (await res.json()) as { stargazers_count?: unknown }
    if (typeof data.stargazers_count !== 'number') {
      throw new Error('no stargazers_count in response')
    }
    return data.stargazers_count
  } catch (err) {
    console.warn(
      `[github] star count for ${repoPath} unavailable, leaving it out:`,
      err instanceof Error ? err.message : err,
    )
    return undefined
  }
}

const counts = new Map<string, Promise<number | undefined>>()

/** Star count of a repository, or `undefined` when GitHub cannot be reached. */
export function getRepoStars(
  repo: string = SITE.repo,
): Promise<number | undefined> {
  let count = counts.get(repo)
  if (!count) {
    count = fetchStars(repo)
    counts.set(repo, count)
  }
  return count
}
