// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Which run of the app this is: what "for this session" means, and ends with.
 *
 * On the desktop it is the process, so every window has the same one and a
 * reload changes nothing. In a browser it is the tab.
 */
import { isStandalone } from '@/lib/platform'
import { STORAGE_PREFIX } from '@/lib/storage-prefix'

const TAB_KEY = `${STORAGE_PREFIX}run`

let run: string | null = null

function ofThisTab(): string {
  const made = crypto.randomUUID()
  try {
    const known = sessionStorage.getItem(TAB_KEY)
    if (known) return known
    sessionStorage.setItem(TAB_KEY, made)
  } catch {
    // Then it ends with a reload, which is sooner and not later.
  }
  return made
}

async function ofTheApp(): Promise<string | null> {
  const { invoke } = await import('@tauri-apps/api/core')
  return invoke<string>('app_run').catch(() => null)
}

/** Resolves once `appRun` can answer. */
export const appRunKnown: Promise<void> = isStandalone
  ? ofTheApp().then((id) => {
      run = id
    })
  : Promise.resolve()

/** Null until it is known, and then nothing that was given for one counts. */
export function appRun(): string | null {
  if (!isStandalone) run ??= ofThisTab()
  return run
}
