// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useTranslation } from 'react-i18next'

import { UNDO_MS } from '@/lib/assistant-core/conversation-trash'

/** Undo, and how long there is left to press it. */
export function UndoButton({ onUndo }: { onUndo: () => void }) {
  const { t } = useTranslation()
  return (
    <button className="memory-undo" onClick={onUndo} type="button">
      <i aria-hidden style={{ animationDuration: `${UNDO_MS}ms` }} />
      <em>{t('assistantDock.conversations.undo')}</em>
    </button>
  )
}
