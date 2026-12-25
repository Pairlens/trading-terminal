// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** What the preview counts, and the copy it counts, for both shells. */
import type { LaunchpadStage } from '@pairlens/shared/instrument-types'

import { track } from '@/lib/analytics-events'

type Surface = 'desktop' | 'mobile'

/** Once a list and a visit: how many cards one reader opens says nothing. */
const counted = new Set<string>()

export function countPreview(stage: LaunchpadStage, surface: Surface): void {
  if (counted.has(`${surface}:${stage}`)) return
  counted.add(`${surface}:${stage}`)
  track('memecoin_preview_opened', { stage, surface })
}

export async function copyCoinAddress(
  address: string,
  stage: LaunchpadStage,
  surface: Surface,
): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(address)
  } catch {
    // No permission, or not a secure page. Nothing was copied, so nothing
    // says that it was.
    return false
  }
  track('memecoin_address_copied', { stage, surface })
  return true
}
