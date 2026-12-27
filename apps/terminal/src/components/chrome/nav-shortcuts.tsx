// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useMemo } from 'react'
import { useNavigate } from '@tanstack/react-router'

import type { ShortcutDefinition } from '@/hooks/use-keyboard-shortcuts'
import { useKeyboardShortcuts } from '@/hooks/use-keyboard-shortcuts'
import { chartTargetFor } from '@/lib/market-ref/link'
import { useRecentPairs } from '@/lib/recent-tickers'
import { lockNow } from '@/lib/security/lock-store'
import { toggleAssistantFrom } from '@/stores/assistant-store'
import { useSettingsDialogStore } from '@/stores/settings-dialog-store'
import { useShellStore } from '@/stores/shell-store'

/**
 * Section jumps and the app-wide chords. Each names a keybinding command; what
 * chord that command answers to is the user's call (see lib/keybindings).
 *
 * It draws nothing. It is a component because it follows the last pair, and
 * that should not render anything but itself.
 */
export function NavShortcuts() {
  const navigate = useNavigate()
  const [recentPairs] = useRecentPairs()
  const lastPair = recentPairs.at(0)
  const shortcuts = useMemo<Array<ShortcutDefinition>>(
    () => [
      {
        commandId: 'navigation.pairs',
        action: () => void navigate({ to: '/' }),
      },
      {
        commandId: 'navigation.charts',
        action: () => {
          if (lastPair) {
            void navigate(chartTargetFor(lastPair))
          } else {
            void navigate({ to: '/' })
          }
        },
      },
      {
        commandId: 'navigation.notifications',
        action: () => void navigate({ to: '/notifications' }),
      },
      {
        commandId: 'navigation.workflows',
        action: () => void navigate({ to: '/workflows' }),
      },
      {
        commandId: 'navigation.indicators',
        action: () => void navigate({ to: '/indicators' }),
      },
      {
        commandId: 'navigation.accounts',
        action: () => void navigate({ to: '/accounts' }),
      },
      {
        commandId: 'navigation.plugins',
        action: () => void navigate({ to: '/plugins' }),
      },
      {
        commandId: 'navigation.workspaceTree',
        action: () => useShellStore.getState().toggleWorkspaceTree(),
      },
      {
        commandId: 'navigation.workspaceStore',
        action: () => void navigate({ to: '/workspace-store' }),
      },
      {
        commandId: 'navigation.bots',
        action: () => void navigate({ to: '/bots' }),
      },
      {
        commandId: 'navigation.research',
        action: () => void navigate({ to: '/research' }),
      },
      {
        commandId: 'general.settings',
        action: () => useSettingsDialogStore.getState().open(),
      },
      {
        commandId: 'general.lockTerminal',
        action: () => lockNow('manual'),
      },
      {
        // Never fires the seal directly — it opens the confirm, because this
        // one stops live automations and the user has to see that first.
        commandId: 'general.hardLock',
        action: () => useSettingsDialogStore.getState().open('security'),
      },
      {
        commandId: 'general.toggleAssistant',
        action: () => toggleAssistantFrom('shortcut'),
        // Fires while a field has focus: the whole point is to reach the
        // assistant without leaving whatever you were typing in.
        allowInInput: true,
      },
    ],
    [navigate, lastPair],
  )
  useKeyboardShortcuts(shortcuts)
  return null
}
