// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * An alert being said, and what it would have done so far.
 *
 * A number that is being typed or dragged is shown and counted right away,
 * but it is only a try: the alert itself changes when the hand lets go.
 */
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { useAlertCandles, useAlertReplay } from './use-alert-replay'
import type { SimpleAlertKind } from '@pairlens/notification-engine/simple-alerts'
import type { AlertDraft } from '@/lib/notifications/alert-draft'
import { useAvailableMarkets } from '@/hooks/use-available-markets'
import { ABOUT, toast } from '@/lib/messages'
import {
  isComplete,
  isLevel,
  newAlertDraft,
  roundLevel,
  specOf,
} from '@/lib/notifications/alert-draft'
import { simpleRule } from '@/lib/notifications/simple-rule'
import { useNotificationStore } from '@/stores/notification-store'

const FIRST_PAIR = 'BTC-USDT'

export function useAlertWords(kept: AlertDraft) {
  const [trial, setTrial] = useState<AlertDraft | null>(null)
  const said = trial ?? kept
  const { candles } = useAlertCandles(
    useMemo(() => simpleRule(specOf(said)).steps, [said]),
    said,
  )
  // Until there is a level, it is the next round number on that side.
  const now = candles.at(-1)?.close ?? 0
  const suggested =
    isLevel(said.way) && said.price <= 0 ? roundLevel(now, said.way) : 0
  const draft = useMemo(
    () => (suggested > 0 ? { ...said, price: suggested } : said),
    [said, suggested],
  )
  const replay = useAlertReplay(
    useMemo(() => simpleRule(specOf(draft)), [draft]),
    draft,
  )
  return { draft, replay, now, trying: trial !== null, setTrial }
}

export type AlertWords = ReturnType<typeof useAlertWords>

/** One that is not there yet. */
export function useNewAlert(
  on: { pair?: string; market?: string },
  kind: SimpleAlertKind,
  onCreated: (ruleId: string) => void,
) {
  const { t } = useTranslation()
  const { defaultMarket } = useAvailableMarkets()
  const create = useNotificationStore((s) => s.createSimpleAlert)
  const [kept, setKept] = useState(() =>
    newAlertDraft(
      { pair: on.pair ?? FIRST_PAIR, market: on.market ?? defaultMarket },
      kind,
    ),
  )
  const words = useAlertWords(kept)
  const { draft, setTrial } = words
  return {
    words,
    keep: (next: AlertDraft | null) => {
      setTrial(null)
      if (next) setKept(next)
    },
    ready: isComplete(draft),
    create: () => {
      const { pair, market } = draft
      const id = create({ pair, market, spec: specOf(draft) })
      toast.success(
        t('notifications.simple.created', { pair }),
        ABOUT.notifications,
      )
      onCreated(id)
    },
  }
}
