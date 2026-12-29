// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { X } from 'lucide-react'

import { cn } from '@pairlens/ui'

import type { PickedPair } from '@/components/pair-picker/pair-finder'
import { PICK, PICK_ICON, PICK_ON } from '@/components/chrome/picks'
import { PairFinder } from '@/components/pair-picker/pair-finder'
import { PaneNotice, PaneNoticeButton } from '@/components/panes/pane-notice'
import { usePaneContext } from '@/lib/layout/pane-context'
import { useOptionalWorkspaceVariables } from '@/lib/layout/workspace-variables-context'
import { useAskPairStore } from '@/stores/ask-pair-store'

/**
 * What a panel that needs a market shows until it has one: the question, then
 * the list to answer it from.
 *
 * When the panel is bound to a workspace variable, picking a market sets the
 * variable, which moves every panel bound to it. Otherwise it is this panel's
 * own. A workspace with variables also offers them, so the panel can follow
 * one instead.
 */
export function PanePairPicker() {
  const { t } = useTranslation()
  const {
    paneId,
    setPaneOverride,
    setVariableValue,
    setPaneBinding,
    clearPaneBinding,
    boundVariableName,
    boundVariableLabel,
  } = usePaneContext()

  const [open, setOpen] = useState(false)
  // A chart just put beside another one asks at once.
  const asked = useAskPairStore((state) => state.paneId === paneId)
  useEffect(() => {
    if (!asked) return
    useAskPairStore.getState().asked()
    setOpen(true)
  }, [asked])

  const varCtx = useOptionalWorkspaceVariables()
  const pairVars = varCtx?.variables.filter((v) => v.type === 'pair') ?? []
  const variable = boundVariableLabel ?? boundVariableName

  const pick = useCallback(
    (pair: PickedPair) => {
      if (boundVariableName) setVariableValue(pair)
      else setPaneOverride('active-pair', pair)
      setOpen(false)
    },
    [boundVariableName, setVariableValue, setPaneOverride],
  )

  if (open) {
    return (
      <div className="flex h-full min-h-0 flex-col">
        <div className="mb-1.5 flex shrink-0 items-center gap-2 text-[13px]">
          <span className="min-w-0 flex-1 truncate text-muted-foreground">
            {boundVariableName
              ? t('layout.panePicker.bindingHint', { variable })
              : t('layout.panePicker.selectPair')}
          </span>
          <button
            type="button"
            aria-label={t('common.cancel')}
            className={PICK_ICON}
            onClick={() => setOpen(false)}
          >
            <X aria-hidden />
          </button>
        </div>
        <PairFinder className="flex-1" maxResults={12} onPick={pick} />
      </div>
    )
  }

  return (
    <PaneNotice
      body={
        boundVariableName
          ? t('layout.panePicker.bindingHint', { variable })
          : undefined
      }
      keep={
        pairVars.length > 0 ? (
          <span className="flex flex-wrap items-center gap-0.5">
            <span className="mr-1.5">
              {t('layout.panePicker.bindToVariable')}
            </span>
            {pairVars.map((v) => (
              <button
                key={v.name}
                type="button"
                aria-pressed={boundVariableName === v.name}
                className={cn(PICK, boundVariableName === v.name && PICK_ON)}
                onClick={() =>
                  boundVariableName === v.name
                    ? clearPaneBinding('active-pair')
                    : setPaneBinding('active-pair', v.name)
                }
              >
                {v.label}
              </button>
            ))}
          </span>
        ) : undefined
      }
      title={
        boundVariableName
          ? t('layout.panePicker.setPair', { variable })
          : t('layout.panePicker.title')
      }
    >
      <PaneNoticeButton onClick={() => setOpen(true)}>
        {t('layout.panePicker.selectPair')}
      </PaneNoticeButton>
      {boundVariableName && (
        <PaneNoticeButton quiet onClick={() => clearPaneBinding('active-pair')}>
          {t('layout.panePicker.unbindFromVariable')}
        </PaneNoticeButton>
      )}
    </PaneNotice>
  )
}
