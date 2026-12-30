// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Desktop auto-update — Spotify/Figma-style in-place updates.
 *
 * The Tauri updater plugin polls the release manifest (latest.json on the
 * public releases repo, see apps/desktop/src-tauri/tauri.conf.json), verifies
 * the minisign signature against the pinned pubkey, and swaps the installed
 * bundle. The frontend's job is the experience around it:
 *
 *   - the leader window checks shortly after launch and every few hours
 *     (multi-window sessions must not double-toast or race two installs)
 *   - an update surfaces as a persistent message with a "Restart & update"
 *     action; installing shows download progress, then relaunches
 *   - that message can wait for days, so its button asks for the newest
 *     version again and installs that one, not the one it was written for
 *   - `checkForUpdates({ manual: true })` backs the macOS menu entry and
 *     gives explicit "you're up to date" feedback
 *
 * What is said, how often, and what a mandatory update is: update-prompt.ts.
 *
 * Browser builds: every export is a no-op (`isStandalone` guard).
 */

import { Download } from 'lucide-react'
import type { Update } from '@tauri-apps/plugin-updater'
import { toast } from '@/lib/messages'
import i18n from '@/lib/i18n'
import { isStandalone } from '@/lib/platform'
import {
  UPDATE_COLOR,
  UPDATE_MESSAGE,
  recommendUpdate,
  sayCheckFailed,
  sayLooking,
  sayUpToDate,
  sayUpdateFailed,
  sayUpdateNotReady,
} from '@/lib/update-prompt'
import { whenWindowVisible } from '@/lib/window-visibility'
import { onWindowLeader } from '@/lib/window-leader'
import { setUpdateRun, useUpdateStore } from '@/stores/update-store'

const FIRST_CHECK_DELAY_MS = 15_000
const CHECK_INTERVAL_MS = 4 * 60 * 60 * 1000
/** How long a pressed button may look for the newest version. */
const LOOK_AGAIN_MS = 10_000

const t = (key: string): string => i18n.t(`updater.${key}`)

let initialized = false
/** From the press on "Restart & update" until it restarts or gives up. */
let installing = false

/**
 * Start background update checks. Called once from the root shell on desktop;
 * safe to call anywhere (no-ops in browsers and on repeat calls).
 */
export function initUpdater(): void {
  if (!isStandalone || initialized) return
  initialized = true

  onWindowLeader((isLeader) => {
    if (!isLeader) return
    window.setTimeout(() => {
      void checkForUpdates()
    }, FIRST_CHECK_DELAY_MS)
    window.setInterval(() => {
      void checkForUpdates()
    }, CHECK_INTERVAL_MS)
  })
}

async function findUpdate(timeout?: number): Promise<Update | null> {
  const { check } = await import('@tauri-apps/plugin-updater')
  return check(timeout === undefined ? undefined : { timeout })
}

/**
 * Check the release manifest. With `manual: true` (menu action) the result is
 * always surfaced — including "up to date" and failures; background checks
 * only surface an actual update.
 */
export async function checkForUpdates(
  opts: { manual?: boolean } = {},
): Promise<void> {
  if (!isStandalone || installing) return
  try {
    const update = await findUpdate()
    if (installing) return
    if (!update) {
      if (!opts.manual) return
      // "You're on the latest version" is no answer while the account asks
      // for a newer one.
      if (useUpdateStore.getState().required) sayUpdateNotReady()
      else sayUpToDate()
      return
    }
    // In background mode the window can be hidden for weeks. A "Restart &
    // update" message in a window nobody can see is an update that never gets
    // applied — hold it until the window is back on screen.
    whenWindowVisible(() => {
      if (installing) return
      recommendUpdate({
        version: update.version,
        accept: () => {
          sayLooking()
          void installNewest(update)
        },
        asked: opts.manual,
      })
    })
  } catch (err) {
    console.warn('[updater] check failed:', err)
    if (opts.manual) sayCheckFailed(err)
  }
}

/**
 * For a button that already said "Restart & update": installs the newest
 * version there is now. `found` is the one the button was offered for. It is
 * only installed when nobody can say whether there is a newer one.
 */
export async function installNewest(found?: Update): Promise<void> {
  if (!isStandalone || installing) return
  installing = true
  setUpdateRun({ step: 'checking' })
  try {
    const update = await findNewest(found)
    if (update) {
      await install(update)
      return
    }
    if (found && !useUpdateStore.getState().required) {
      // The release was taken back, so this version is the newest again.
      setUpdateRun({ step: 'idle' })
      sayUpToDate()
    } else {
      sayUpdateNotReady()
    }
  } catch (err) {
    console.error('[updater] install failed:', err)
    sayUpdateFailed(err)
  }
  installing = false
}

async function findNewest(found?: Update): Promise<Update | null> {
  try {
    return await findUpdate(LOOK_AGAIN_MS)
  } catch (err) {
    if (!found) throw err
    console.warn('[updater] no answer, installing the one found before:', err)
    return found
  }
}

async function install(update: Update): Promise<void> {
  const showProgress = (percent: number | null) => {
    setUpdateRun({ step: 'downloading', percent })
    toast.loading(t('downloading'), {
      id: UPDATE_MESSAGE,
      icon: Download,
      color: UPDATE_COLOR,
      // The message itself fills up.
      progress: percent ?? undefined,
      description: percent === null ? undefined : `${percent}%`,
      duration: Infinity,
    })
  }

  showProgress(null)
  let total: number | undefined
  let downloaded = 0
  let lastShown = -1
  await update.downloadAndInstall((event) => {
    switch (event.event) {
      case 'Started':
        total = event.data.contentLength
        break
      case 'Progress': {
        downloaded += event.data.chunkLength
        if (!total) break
        const percent = Math.min(100, Math.round((downloaded / total) * 100))
        // Re-render the toast at most once per percent step.
        if (percent !== lastShown) {
          lastShown = percent
          showProgress(percent)
        }
        break
      }
      case 'Finished':
        setUpdateRun({ step: 'installing' })
        toast.loading(t('installing'), {
          id: UPDATE_MESSAGE,
          color: UPDATE_COLOR,
          description: undefined,
          duration: Infinity,
        })
        break
    }
  })

  // On Windows the installer exits the app itself; on macOS/Linux the new
  // bundle is staged and takes effect on relaunch.
  toast.success(t('restarting'), { id: UPDATE_MESSAGE })
  const { relaunch } = await import('@tauri-apps/plugin-process')
  await relaunch()
}
