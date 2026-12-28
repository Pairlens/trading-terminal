// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Just this order, or the next ones too: this session, today, always.
 *
 * On the card of an AI that wants to trade, whoever's AI it is. What it means is
 * said in a sentence as soon as somebody picks more than one order, before the
 * button that makes it so.
 */
import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { cn } from '@pairlens/ui/lib/utils'
import type { TFunction } from 'i18next'

import type { Lasts, OrderMode } from '@/lib/orders/standing-ok'
import { PICK, PICK_ON } from '@/components/chrome/picks'
import { LASTS } from '@/lib/orders/standing-ok'

export type Allows = 'once' | Lasts

/** Whole literals, so the audit of the translations can see them. */
export function lastsLabel(lasts: Lasts, t: TFunction): string {
  switch (lasts) {
    case 'session':
      return t('standingOk.session')
    case 'today':
      return t('standingOk.today')
    case 'always':
      return t('standingOk.always')
  }
}

export function lastsSentence(
  lasts: Lasts,
  mode: OrderMode,
  venue: string,
  t: TFunction,
): string {
  const live = mode === 'live'
  switch (lasts) {
    case 'session':
      return live
        ? t('standingOk.liveSession', { venue })
        : t('standingOk.paperSession')
    case 'today':
      return live
        ? t('standingOk.liveToday', { venue })
        : t('standingOk.paperToday')
    case 'always':
      return live
        ? t('standingOk.liveAlways', { venue })
        : t('standingOk.paperAlways')
  }
}

export function OrderLasts({
  value,
  onChange,
  mode,
  venue,
  disabled,
}: {
  value: Allows
  onChange: (value: Allows) => void
  mode: OrderMode
  venue: string
  disabled: boolean
}) {
  const { t } = useTranslation()
  const id = useId()
  return (
    <div className="mb-3.5">
      <p id={id} className="text-[12px] text-muted-foreground">
        {t('standingOk.allow')}
      </p>
      <div
        role="group"
        aria-labelledby={id}
        // Two and two on a phone: four do not fit beside each other in most
        // languages.
        className="mt-1.5 flex flex-wrap gap-0.5 rounded-board bg-well p-[3px] max-md:grid max-md:grid-cols-2 max-md:bg-card"
      >
        {(['once', ...LASTS] as const).map((it) => (
          <button
            key={it}
            type="button"
            aria-pressed={value === it}
            disabled={disabled}
            onClick={() => onChange(it)}
            className={cn(
              PICK,
              'h-[26px] flex-auto px-2 max-md:h-11 max-md:rounded-[11px] max-md:text-[15px]',
              value === it && PICK_ON,
            )}
          >
            {it === 'once' ? t('standingOk.once') : lastsLabel(it, t)}
          </button>
        ))}
      </div>
      {value === 'once' ? null : (
        <p
          aria-live="polite"
          className="mt-2 text-[13px] leading-snug text-pretty"
        >
          {lastsSentence(value, mode, venue, t)}{' '}
          {mode === 'live' ? t('standingOk.careful') : null}{' '}
          {t('standingOk.takeBack')}
        </p>
      )}
    </div>
  )
}
