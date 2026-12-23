// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useTranslation } from 'react-i18next'
import { AlertTriangle, Check, Eye, RotateCcw } from 'lucide-react'
import { useMemo, useState } from 'react'

import { Badge } from '@pairlens/ui/components/ui/badge'
import { Button } from '@pairlens/ui/components/ui/button'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@pairlens/ui/components/ui/tooltip'

import { validateRule } from '@pairlens/notification-engine/validator'

import { DiffPanel } from './diff-panel'
import { ABOUT, toast } from '@/lib/messages'
import { useNotificationStore } from '@/stores/notification-store'
import { syncWebhookHostGrants } from '@/lib/notifications/webhook-grants'
import { reloadForGrants } from '@/lib/plugins/network-grants'

type CommitBarProps = {
  hasCycles?: boolean
  onBeforeCommit?: () => void
}

export function CommitBar({ hasCycles, onBeforeCommit }: CommitBarProps) {
  const { t } = useTranslation()
  const draft = useNotificationStore((s) => s.draft)
  const hasChanges = useNotificationStore(
    (s) => (s.draft?.pendingChanges.length ?? 0) > 0,
  )
  const changeCount = useNotificationStore(
    (s) => s.draft?.pendingChanges.length ?? 0,
  )
  const commitDraft = useNotificationStore((s) => s.commitDraft)
  const discardDraft = useNotificationStore((s) => s.discardDraft)
  const getPendingDiff = useNotificationStore((s) => s.getPendingDiff)

  const [diffOpen, setDiffOpen] = useState(false)

  // Full structural + per-step validation, recomputed as the draft changes.
  // Cycles are surfaced separately by the canvas (red edges).
  const validationErrors = useMemo(() => {
    if (!draft) return []
    const result = validateRule({
      ...draft.baseSnapshot,
      steps: draft.currentSteps,
      edges: draft.currentEdges,
    })
    return result.errors.filter((e) => !e.message.includes('cycle'))
  }, [draft])

  if (!draft) return null

  const invalid = validationErrors.length > 0

  const handleCommit = () => {
    if (hasCycles) {
      toast.error(t('notifications.builder.commitBar.cannotSaveTitle'), {
        description: t('notifications.builder.commitBar.cycleError'),
      })
      return
    }
    if (invalid) {
      toast.error(t('notifications.builder.commitBar.cannotSaveTitle'), {
        description: validationErrors
          .slice(0, 4)
          .map((e) => e.message)
          .join(' · '),
      })
      return
    }
    // Ensure all canvas state is synced to store before committing
    onBeforeCommit?.()
    commitDraft()
    toast.success(
      t('notifications.builder.commitBar.saved'),
      ABOUT.notifications,
    )

    // On desktop a webhook host has to be added to the CSP allowlist or the
    // delivery fetch is blocked outright. Do it from the committed rules, and
    // say so — the widened policy only applies on the next document load.
    void syncWebhookHostGrants(useNotificationStore.getState().rules)
      .then((outcome) => {
        if (outcome.status !== 'granted') return
        toast.info(
          t('notifications.builder.commitBar.webhookHostAllowed', {
            hosts: outcome.hosts.join(', '),
          }),
          {
            ...ABOUT.notifications,
            duration: 10_000,
            action: {
              label: t('notifications.builder.commitBar.reload'),
              onClick: reloadForGrants,
            },
          },
        )
      })
      .catch(() => {
        toast.error(t('notifications.builder.commitBar.webhookHostFailed'))
      })
  }

  return (
    <>
      {/* The column's footer: one hairline over the canvas well above it. */}
      <div className="flex shrink-0 items-center justify-between border-t border-(--pane-rule) px-3 py-2">
        <div className="flex items-center gap-2">
          {hasCycles && (
            <Badge
              variant="outline"
              className="h-5 border-transparent bg-down-wash px-1.5 text-[11px] text-down"
            >
              <AlertTriangle className="mr-1 size-3" />
              {t('notifications.builder.commitBar.cycleDetected')}
            </Badge>
          )}
          {invalid && (
            <Tooltip>
              <TooltipTrigger
                render={
                  <Badge
                    variant="outline"
                    className="h-5 cursor-default border-transparent bg-well px-1.5 text-[11px] text-caution"
                  >
                    <AlertTriangle className="mr-1 size-3" />
                    {t('notifications.builder.commitBar.issueCount', {
                      count: validationErrors.length,
                    })}
                  </Badge>
                }
              />
              <TooltipContent side="top" className="max-w-72">
                <ul className="list-disc space-y-0.5 pl-3 text-xs">
                  {validationErrors.slice(0, 6).map((e, i) => (
                    <li key={i}>{e.message}</li>
                  ))}
                  {validationErrors.length > 6 && (
                    <li>
                      {t('notifications.builder.commitBar.moreIssues', {
                        count: validationErrors.length - 6,
                      })}
                    </li>
                  )}
                </ul>
              </TooltipContent>
            </Tooltip>
          )}
          {hasChanges ? (
            <Badge
              variant="outline"
              className="h-5 border-transparent bg-well px-1.5 text-[11px] text-caution"
            >
              {t('notifications.builder.commitBar.pendingChangeCount', {
                count: changeCount,
              })}
            </Badge>
          ) : (
            !hasCycles && (
              <span className="text-xs text-muted-foreground">
                {t('notifications.builder.commitBar.noChanges')}
              </span>
            )
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {hasChanges && (
            <Button
              variant="ghost"
              size="sm"
              className="h-7 gap-1 text-xs"
              onClick={() => setDiffOpen(true)}
            >
              <Eye className="size-3" />
              {t('notifications.builder.commitBar.review')}
            </Button>
          )}
          <Button
            variant="ghost"
            size="sm"
            className="h-7 gap-1 text-xs text-muted-foreground"
            disabled={!hasChanges}
            onClick={discardDraft}
          >
            <RotateCcw className="size-3" />
            {t('notifications.builder.commitBar.discard')}
          </Button>
          <Button
            size="sm"
            className="h-7 gap-1 text-xs"
            disabled={!hasChanges || hasCycles || invalid}
            onClick={handleCommit}
          >
            <Check className="size-3" />
            {t('notifications.builder.commitBar.commit')}
          </Button>
        </div>
      </div>

      <DiffPanel
        open={diffOpen}
        onOpenChange={setDiffOpen}
        diff={getPendingDiff()}
      />
    </>
  )
}
