// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Web update prompt — the browser sibling of updater.ts.
 *
 * A deploy to terminal.pairlens.finance swaps the bundle under long-lived
 * tabs without telling them. Every build bakes in its version and a build id
 * and emits both to /version.json (see vite.config.ts); a tab is stale when
 * either the release ran ahead of it or the build id simply stopped matching.
 * When that happens the tab gets the same message as desktop, with "Refresh" (a
 * plain reload) standing in for "Restart & update" (update-prompt.ts).
 *
 * The build id is what makes this honest between releases. The web terminal
 * redeploys on every push to main while the version only moves on
 * `bun run release`, so a version-only check sees nothing for weeks at a time
 * — and meanwhile every deploy has rewritten the content hashes those tabs
 * still point at. `@/lib/lazy-chunk` catches the tabs that reach a dead chunk
 * before the prompt reaches them; this is the half that asks first.
 *
 * Checks run shortly after load, on an interval, and when a hidden tab comes
 * back to the foreground — that's the moment a days-old tab is most likely
 * stale. Each tab checks for itself: a reload is per-tab, so leader election
 * would only hide the prompt from the windows that need it.
 *
 * Desktop builds: every export is a no-op (`isStandalone` guard) — the Tauri
 * updater owns that surface. Dev servers never check.
 */

import { isVersionBelow } from '@pairlens/shared/client-version'
import { BUILD_ID, BUILD_VERSION } from '@/lib/app-version'
import { isStandalone } from '@/lib/platform'
import {
  recommendUpdate,
  sayCheckFailed,
  sayUpToDate,
  sayUpdateNotReady,
} from '@/lib/update-prompt'
import { setUpdateRun, useUpdateStore } from '@/stores/update-store'

const FIRST_CHECK_DELAY_MS = 60_000
const CHECK_INTERVAL_MS = 60 * 60 * 1000
/** Don't re-fetch on every tab switch — only after a real absence. */
const FOCUS_CHECK_MIN_GAP_MS = 10 * 60 * 1000

let initialized = false
let lastCheckAt = 0

/**
 * Start background version checks. Called once from the root shell in
 * browsers; safe to call anywhere (no-ops on desktop, in dev, and on repeat
 * calls).
 */
export function initWebUpdater(): void {
  if (isStandalone || initialized) return
  if (import.meta.env.DEV) return
  initialized = true

  window.setTimeout(() => {
    void checkForNewVersion()
  }, FIRST_CHECK_DELAY_MS)
  window.setInterval(() => {
    void checkForNewVersion()
  }, CHECK_INTERVAL_MS)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return
    if (Date.now() - lastCheckAt < FOCUS_CHECK_MIN_GAP_MS) return
    void checkForNewVersion()
  })
}

/**
 * Manual check — the browser counterpart of the desktop
 * `checkForUpdates({ manual: true })`, behind the same affordances (omni
 * search action, settings footer button). Unlike background checks the
 * result is always surfaced: "up to date", the refresh prompt, or a failure.
 * A dev server serves the working tree over HMR, so there it answers
 * up-to-date outright instead of reading the SPA fallback as a manifest.
 */
export async function checkForWebUpdates(): Promise<void> {
  if (isStandalone) return
  if (import.meta.env.DEV) {
    sayUpToDate()
    return
  }
  await checkForNewVersion({ manual: true })
}

/**
 * For a button that already said "Refresh". When the account asks for a newer
 * version than the site serves, a reload would come back to the same page, so
 * that is said instead.
 */
export async function refreshToNewest(): Promise<void> {
  if (isStandalone) return
  setUpdateRun({ step: 'checking' })
  const { required } = useUpdateStore.getState()
  const served = await readManifest().catch(() => null)
  if (required && served && isVersionBelow(served.version, required)) {
    sayUpdateNotReady()
    return
  }
  window.location.reload()
}

type VersionManifest = { version: string; build: string }

async function readManifest(): Promise<VersionManifest> {
  const res = await fetch('/version.json', { cache: 'no-store' })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const data = (await res.json()) as {
    version?: unknown
    build?: unknown
  } | null
  if (typeof data?.version !== 'string') {
    throw new Error('malformed version manifest')
  }
  return {
    version: data.version,
    build: typeof data.build === 'string' ? data.build : '',
  }
}

async function checkForNewVersion(
  opts: { manual?: boolean } = {},
): Promise<void> {
  lastCheckAt = Date.now()
  try {
    const { version, build } = await readManifest()
    if (
      !isNewer(version, BUILD_VERSION) &&
      !isDifferentBuild(build, BUILD_ID)
    ) {
      if (!opts.manual) return
      // "You're on the latest version" is no answer while the account asks
      // for a newer one.
      if (useUpdateStore.getState().required) sayUpdateNotReady()
      else sayUpToDate()
      return
    }
    recommendUpdate({
      // Dropped when the release number hasn't moved: a deploy between
      // releases is still worth refreshing for, but "Pairlens 0.1.4" under
      // "Update available" on a tab already running 0.1.4 reads like a bug.
      version: version === BUILD_VERSION ? undefined : version,
      accept: () => window.location.reload(),
      asked: opts.manual,
    })
  } catch (err) {
    // Offline, a network hiccup, or the SPA fallback answering with HTML for
    // a missing manifest — for background checks all fine, the next check
    // will try again. A manual check owes an answer.
    if (opts.manual) sayCheckFailed(err)
  }
}

/**
 * Strictly-newer semver compare. Anything that isn't plain `x.y.z` (dev
 * placeholders, a mangled response) compares as not-newer — a wrong "you're
 * stale" prompt is worse than a missed one, and a rollback deploy shouldn't
 * nag people already on the pulled version.
 */
export function isNewer(remote: string, local: string): boolean {
  return isVersionBelow(local, remote)
}

/**
 * A build id that is present on both sides and simply doesn't match. Missing
 * on either side means "can't tell" — a deploy predating the build id, or a
 * bundle built outside vite — and can't-tell must not prompt, because the
 * version compare above is still a valid answer on its own.
 */
export function isDifferentBuild(remote: string, local: string): boolean {
  if (!remote || !local) return false
  return remote !== local
}
