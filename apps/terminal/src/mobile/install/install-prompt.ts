// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Whether Pairlens runs as an app on this phone, and Android's own prompt.
 *
 * Chrome fires `beforeinstallprompt` once, often before React is there, so an
 * inline script in `routes/__root.tsx` (`INSTALL_PROMPT_SCRIPT`) keeps the
 * event on `window` and says so. The prompt can be shown once per event;
 * Chrome sends a new one when it was refused.
 */
import { useSyncExternalStore } from 'react'

import { installWay } from './install-way'
import type { InstallWay } from './install-way'
import { track } from '@/lib/analytics-events'
import { haptic } from '@/lib/haptics'

type InstallPrompt = Event & {
  prompt: () => Promise<{ outcome: 'accepted' | 'dismissed' }>
}

declare global {
  interface Window {
    __pairlensInstall?: { prompt: InstallPrompt | null; installed: boolean }
  }
  interface Navigator {
    /** iOS only: opened from the Home Screen. */
    standalone?: boolean
  }
}

/** What the inline script dispatches when either of the two changes. */
const CHANGED = 'pairlens:install'
/** Android shares its storage with the app, so the browser can remember. */
const INSTALLED_KEY = 'pairlens:mobile.installed'

export function runsAsApp(): boolean {
  if (typeof window === 'undefined') return false
  return (
    window.navigator.standalone === true ||
    window.matchMedia('(display-mode: standalone)').matches
  )
}

function remembered(): boolean {
  try {
    return localStorage.getItem(INSTALLED_KEY) === '1'
  } catch {
    return false
  }
}

function remember(installed: boolean): void {
  try {
    if (installed) localStorage.setItem(INSTALLED_KEY, '1')
    else localStorage.removeItem(INSTALLED_KEY)
  } catch {
    // Without storage the guide stays where it was. Nothing breaks.
  }
}

/** Null when it is installed already, or cannot be. */
export function currentWay(): InstallWay | null {
  if (typeof window === 'undefined') return null
  if (runsAsApp()) {
    remember(true)
    return null
  }
  const caught = window.__pairlensInstall
  // A browser that offers to install it is saying that it is not installed.
  if (caught?.prompt) remember(false)
  else if (caught?.installed) remember(true)
  const way = installWay({
    userAgent: navigator.userAgent,
    touchPoints: navigator.maxTouchPoints,
    canPrompt: Boolean(caught?.prompt),
  })
  return way?.startsWith('android') && remembered() ? null : way
}

function subscribe(listener: () => void): () => void {
  window.addEventListener(CHANGED, listener)
  return () => window.removeEventListener(CHANGED, listener)
}

export function useInstallWay(): InstallWay | null {
  return useSyncExternalStore(subscribe, currentWay, () => null)
}

/** Android's own question, asked now. */
export async function askToInstall(): Promise<void> {
  const accepted = await promptInstall().catch(() => false)
  track('install_prompt_answered', { accepted })
  if (accepted) haptic('success')
}

/** True once the person has said yes to it. */
async function promptInstall(): Promise<boolean> {
  const caught = window.__pairlensInstall
  if (!caught?.prompt) return false
  const { outcome } = await caught.prompt.prompt()
  // Used up, whatever the answer was.
  caught.prompt = null
  if (outcome === 'accepted') remember(true)
  window.dispatchEvent(new Event(CHANGED))
  return outcome === 'accepted'
}
