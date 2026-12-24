// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A new alert without leaving the chart: the same sentence as on the
 * Notifications page, about the pair you are looking at. It is armed the
 * moment it is created.
 */
import { useTranslation } from 'react-i18next'

import { Button } from '@pairlens/ui/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@pairlens/ui/components/ui/dialog'

import { AlertChannels } from './alert-channels'
import { AlertPicture, useMessage } from './alert-picture'
import { AlertSentence } from './alert-sentence'
import { useNewAlert } from './use-alert-words'
import type { SimpleAlertKind } from '@pairlens/notification-engine/simple-alerts'
import type { CSSProperties } from 'react'
import { hasChannel } from '@/lib/notifications/alert-draft'

type NewAlertProps = {
  /** Pair the caller was looking at. */
  defaultPair?: string
  defaultMarket?: string
  /** Which of the two the caller asked for; every word can still change. */
  defaultKind?: SimpleAlertKind
}

export function NewAlertDialog({
  open,
  onOpenChange,
  ...about
}: NewAlertProps & {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        style={{ '--section': 'var(--section-notifications)' } as CSSProperties}
        className="@container/flow flex max-h-[min(860px,calc(100dvh-2rem))] flex-col gap-0 overflow-hidden rounded-[24px] p-0 sm:max-w-[min(860px,calc(100%-2rem))] [&>[data-slot=dialog-close]]:text-ink [&>[data-slot=dialog-close]]:hover:bg-ink/13"
      >
        {/* Its answers start over with every opening. */}
        <NewAlert {...about} onClose={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  )
}

function NewAlert({
  defaultPair,
  defaultMarket,
  defaultKind = 'price-level',
  onClose,
}: NewAlertProps & { onClose: () => void }) {
  const { t } = useTranslation()
  const { words, keep, ready, create } = useNewAlert(
    { pair: defaultPair, market: defaultMarket },
    defaultKind,
    onClose,
  )
  const { draft, setTrial } = words
  const message = useMessage(words)
  return (
    <>
      <DialogTitle className="sr-only">
        {t('notifications.simple.newTitle')}
      </DialogTitle>
      <DialogDescription className="sr-only">
        {t('notifications.simple.newDescription')}
      </DialogDescription>
      <AlertSentence
        draft={draft}
        candles={words.replay.candles}
        onTry={setTrial}
        onKeep={keep}
        className="shrink-0 rounded-none"
        textClassName="pt-6 pr-14 pb-7 pl-6 text-[clamp(26px,5.4cqi,46px)]"
      />
      <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-6">
        <AlertPicture
          words={words}
          onKeep={keep}
          className="h-[300px] shrink-0"
        />
        <AlertChannels
          channels={draft.channels}
          message={message}
          onChange={(channels) => keep({ ...draft, channels })}
          className="shrink-0 grid-cols-[repeat(auto-fit,minmax(230px,1fr))]"
        />
      </div>
      <div className="flex shrink-0 items-center gap-4 border-t border-(--pane-rule) px-6 py-4">
        <p className="min-w-0 flex-1 text-[12.5px] leading-[1.4] text-pretty text-muted-foreground">
          {hasChannel(draft)
            ? t('notifications.write.runsWhileOpen')
            : t('notifications.write.noChannel')}
        </p>
        <Button size="lg" disabled={!ready} onClick={create}>
          {t('notifications.simple.create')}
        </Button>
      </div>
    </>
  )
}
