// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// ── Approve or decline a surface action ──────────────────────────────
//
// A surface can mark one of its actions `needsApproval`. Those are
// declared to the model WITHOUT an execute, so the AI SDK parks the
// call in `input-available` and the run waits here until the user
// answers. Approving runs the action for real and reports the result
// back into the conversation, which is what lets the model carry on
// knowing what actually happened.
//
// Trading has its own richer card (paper/live toggle, press-and-hold,
// standing consent). This is the generic one, for everything a pane
// wants confirmed before it happens.

import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, X } from 'lucide-react'

import { Button } from '@pairlens/ui/components/ui/button'
import { Spinner } from '@pairlens/ui/components/ui/spinner'

export type AssistantApprovalCardProps = {
  /** Model-facing action name, shown humanized. */
  title: string
  /** What the action will do, from the action's own description. */
  description: string
  /** The arguments the model chose, rendered for review. */
  args: Record<string, unknown> | undefined
  /** Set once answered, so replayed history renders as a record. */
  outcome: 'approved' | 'declined' | null
  onApprove: () => Promise<void> | void
  onDecline: () => void
}

export function AssistantApprovalCard({
  title,
  description,
  args,
  outcome,
  onApprove,
  onDecline,
}: AssistantApprovalCardProps) {
  const { t } = useTranslation()
  const [busy, setBusy] = useState(false)

  const argEntries = Object.entries(args ?? {}).filter(
    ([, value]) => value !== undefined && value !== null && value !== '',
  )

  return (
    <div className="assistant-tile px-3.5 pt-3 pb-3.5">
      <h3 className="font-display text-[21px] leading-tight font-semibold tracking-[-0.035em]">
        {title}
      </h3>
      <p className="text-muted-foreground mt-1.5 text-[13.5px] leading-[1.4]">
        {description}
      </p>

      {argEntries.length > 0 ? (
        <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2.5">
          {argEntries.map(([key, value]) => (
            <div key={key} className="min-w-0">
              <dt className="text-muted-foreground text-[12px]">{key}</dt>
              <dd className="truncate font-mono text-[14px]">
                {typeof value === 'string' ? value : JSON.stringify(value)}
              </dd>
            </div>
          ))}
        </dl>
      ) : null}

      {outcome ? (
        <p className="mt-3 flex items-center gap-2 text-[14px] font-semibold">
          {outcome === 'approved' ? (
            <Check className="size-4" strokeWidth={2.25} />
          ) : (
            <X className="size-4" strokeWidth={2.25} />
          )}
          {outcome === 'approved'
            ? t('assistantDock.approvalApproved')
            : t('assistantDock.approvalDeclined')}
        </p>
      ) : (
        <div className="mt-3.5 grid grid-cols-[auto_1fr] gap-2">
          <Button
            variant="secondary"
            size="lg"
            className="h-[46px]"
            disabled={busy}
            onClick={onDecline}
          >
            {t('assistantDock.approvalDecline')}
          </Button>
          {/* Cream, not green: nothing here moves money. */}
          <Button
            variant="solid"
            size="lg"
            className="h-[46px]"
            disabled={busy}
            onClick={async () => {
              setBusy(true)
              try {
                await onApprove()
              } finally {
                setBusy(false)
              }
            }}
          >
            {busy ? <Spinner /> : null}
            {t('assistantDock.approvalApprove')}
          </Button>
        </div>
      )}
    </div>
  )
}
