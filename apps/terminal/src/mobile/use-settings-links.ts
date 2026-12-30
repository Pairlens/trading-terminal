// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What both shells share ("Change region", in a notice or a window) asks for a
 * page of the settings through one store. The desktop answers it with its
 * dialog. Here it is a screen.
 */
import { useEffect } from 'react'

import { useMobileActions } from './mobile-focus-context'
import type { MobileSettingsSection } from './mobile-focus-context'
import { useSettingsDialogStore } from '@/stores/settings-dialog-store'

export function useSettingsLinks(): void {
  const { pushOverlay } = useMobileActions()
  const { isOpen, section, close } = useSettingsDialogStore()

  // In an effect, so that a window that closes on the same press is gone from
  // the pile of screens before this one is put on it.
  useEffect(() => {
    if (!isOpen) return
    close()
    pushOverlay({
      kind: 'settings',
      ...(section ? { section: section as MobileSettingsSection } : {}),
    })
  }, [isOpen, section, close, pushOverlay])
}
