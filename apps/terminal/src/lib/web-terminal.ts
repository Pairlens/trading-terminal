// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * An address somebody else can open.
 *
 * In a browser that is this very site, whichever deployment it is. The desktop
 * app lives at an address only it understands, so a link copied there points
 * at the hosted web terminal.
 */
import { isStandalone } from '@/lib/platform'

export const HOSTED_TERMINAL = 'https://terminal.pairlens.finance'

export function webTerminalUrl(path: string): string {
  const base =
    isStandalone || typeof window === 'undefined'
      ? HOSTED_TERMINAL
      : window.location.origin
  return `${base}${path}`
}
