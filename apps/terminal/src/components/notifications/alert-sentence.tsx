// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** An alert is a sentence, and these are the words you can change in it. */
import { PERCENT_WINDOWS } from '@pairlens/notification-engine/simple-alerts'
import { useMemo, useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'

import type { NumberIdea } from '@/components/chrome/ask-number'
import type { AlertDraft, AlertWay } from '@/lib/notifications/alert-draft'
import type { AlertBar } from '@/lib/notifications/rehearsal'
import { AskNumber } from '@/components/chrome/ask-number'
import { AskField, AskWord } from '@/components/chrome/ask-word'
import { PairWord } from '@/components/pair-picker/pair-word'
import { VenueWord } from '@/components/pair-picker/venue-word'
import { useAvailableMarkets } from '@/hooks/use-available-markets'
import {
  ALERT_WAYS,
  isLevel,
  levelIdeas,
  specOf,
} from '@/lib/notifications/alert-draft'
import { rehearse } from '@/lib/notifications/rehearsal'
import { simpleRule } from '@/lib/notifications/simple-rule'
import { readAmount } from '@/lib/read-number'
import { plainNumber } from '@/lib/workflows/step-text'

const PERCENTS = [10, 5, 3, 2]

export function AlertSentence({
  draft,
  candles,
  onTry,
  onKeep,
  className,
  textClassName,
}: {
  draft: AlertDraft
  /** What it is counted on, for the numbers worth picking. */
  candles: ReadonlyArray<AlertBar>
  onTry: (draft: AlertDraft | null) => void
  /** Settled. Null puts back what was there before trying. */
  onKeep: (draft: AlertDraft | null) => void
  className?: string
  textClassName?: string
}) {
  const { t } = useTranslation()
  const { markets } = useAvailableMarkets()
  const [open, setOpen] = useState(false)
  const { pair, market, way, price, percent, window } = draft
  const venue = markets.find((one) => one.value === market)?.label ?? market
  const level = isLevel(way)

  const ideas = useMemo((): Array<NumberIdea> => {
    if (!open) return []
    const rang = (next: AlertDraft) => {
      const rings = rehearse(simpleRule(specOf(next)), candles, next)?.rings
      return rings && candles.length > 0
        ? t('notifications.write.rang', { count: rings.length })
        : undefined
    }
    if (isLevel(way))
      return levelIdeas(candles).map((idea) => ({
        value: idea.price,
        text: plainNumber(idea.price),
        hint: t(`notifications.write.idea.${idea.id}`),
        result: rang({ ...draft, price: idea.price }),
      }))
    return PERCENTS.map((value) => ({
      value,
      text: `${value}%`,
      result: rang({ ...draft, percent: value }),
    }))
  }, [open, candles, draft, way, t])

  const say = (value: number): AlertDraft =>
    level ? { ...draft, price: value } : { ...draft, percent: value }

  return (
    <AskField
      fill="var(--section-notifications)"
      className={className}
      textClassName={textClassName}
    >
      <Trans
        i18nKey={
          level
            ? 'notifications.write.sentenceLevel'
            : way === 'either'
              ? 'notifications.write.sentenceEither'
              : 'notifications.write.sentenceMove'
        }
        components={{
          br: <br />,
          pair: (
            <PairWord
              market={market}
              venue={venue}
              pair={pair}
              // Another coin, another price: the level starts over.
              onChange={(next) => onKeep({ ...draft, pair: next, price: 0 })}
            />
          ),
          venue: (
            <VenueWord
              market={market}
              venues={markets}
              onChange={(next) => onKeep({ ...draft, market: next })}
            />
          ),
          way: (
            <AskWord<AlertWay>
              label={t('notifications.write.way')}
              value={way}
              options={ALERT_WAYS.map((value) => ({
                value,
                label: t(`notifications.write.ways.${value}`),
                hint: t(`notifications.write.wayHints.${value}`),
              }))}
              onChange={(next) => onKeep({ ...draft, way: next })}
            />
          ),
          amount: (
            <AskNumber
              label={
                level
                  ? t('notifications.node.price')
                  : t('notifications.node.percent')
              }
              text={
                level
                  ? price > 0
                    ? plainNumber(price)
                    : ''
                  : `${plainNumber(percent)}%`
              }
              ideas={ideas}
              note={
                level
                  ? t('notifications.write.typeOrDrag')
                  : t('notifications.write.typeAny')
              }
              read={readAmount}
              onTry={(value) => onTry(value === null ? null : say(value))}
              onKeep={(value) => onKeep(value === null ? null : say(value))}
              onOpenChange={setOpen}
            />
          ),
          window: (
            <AskWord
              label={t('notifications.simple.within')}
              value={window}
              options={PERCENT_WINDOWS.map((value) => ({
                value,
                label: value,
              }))}
              onChange={(next) => onKeep({ ...draft, window: next })}
            />
          ),
        }}
      />
    </AskField>
  )
}
