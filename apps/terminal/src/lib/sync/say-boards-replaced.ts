// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { LayoutTemplate } from 'lucide-react'

import i18n from '@/lib/i18n'
import { say } from '@/lib/messages'

/**
 * Signing in on a device that had boards of its own, or changing one here
 * while it changed elsewhere. It stays until somebody answers: this is the
 * only place those boards can still be had back from.
 */
export function sayBoardsReplaced(putBack: () => void): void {
  say(
    {
      icon: LayoutTemplate,
      color: 'var(--field-cyan)',
      title: i18n.t('messages.boardsReplaced'),
      stays: true,
      actions: [{ label: i18n.t('messages.undo'), onPress: putBack }],
    },
    'boards-replaced',
  )
}
