// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Which orders an AI may place without asking, one row for all paper accounts
 * and one for each exchange with a live one. The same rows for the assistant
 * and for an agent from outside; each keeps its own answers.
 *
 * Real money is held for, like an order. Taking it back is one press.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Segments, SettingsButton, SettingsRow } from './settings-kit'
import type { Allows } from '@/components/copilot/order-lasts'
import type { Lasts, OkFor, StandingOk } from '@/lib/orders/standing-ok'
import { lastsLabel, lastsSentence } from '@/components/copilot/order-lasts'
import { OrderButton } from '@/components/terminal/order-button/order-button'
import { useAvailableMarkets } from '@/hooks/use-available-markets'
import { LASTS, okFor, stillGiven } from '@/lib/orders/standing-ok'
import { tradeHoldMs } from '@/lib/settings/trade-confirm'
import {
  CREDENTIAL_SCHEMAS,
  useCredentialsStore,
} from '@/stores/credentials-store'

export function OrdersAlone({
  oks,
  onAllow,
  onTakeBack,
}: {
  oks: ReadonlyArray<StandingOk>
  /** False when they did not finish what allowing it takes. */
  onAllow: (what: OkFor, lasts: Lasts) => Promise<boolean>
  onTakeBack: (what: OkFor) => void
}) {
  const accounts = useCredentialsStore((state) => state.credentials)
  const given = stillGiven(oks)
  const live = new Set([
    ...accounts
      .filter(({ mode }) => mode === 'live')
      .map(({ market }) => market.toLowerCase()),
    // Given on the card of an exchange that shares a key with another one, or
    // for an account that is gone by now.
    ...given.flatMap(({ market }) => market ?? []),
  ])
  return [okFor('paper', ''), ...[...live].map((it) => okFor('live', it))].map(
    (what) => (
      <Row
        key={what.market ?? 'paper'}
        what={what}
        ok={given.find(
          (it) => it.mode === what.mode && it.market === what.market,
        )}
        onAllow={onAllow}
        onTakeBack={onTakeBack}
      />
    ),
  )
}

function Row({
  what,
  ok,
  onAllow,
  onTakeBack,
}: {
  what: OkFor
  ok: StandingOk | undefined
  onAllow: (what: OkFor, lasts: Lasts) => Promise<boolean>
  onTakeBack: (what: OkFor) => void
}) {
  const { t } = useTranslation()
  const { markets } = useAvailableMarkets()
  /** Real money, picked and not held for yet. */
  const [about, setAbout] = useState<Lasts | null>(null)
  const { mode, market } = what
  const venue =
    markets.find(({ value }) => value === market)?.label ??
    CREDENTIAL_SCHEMAS[market ?? '']?.label ??
    market ??
    ''
  const title =
    mode === 'paper'
      ? t('standingOk.paperAccounts')
      : t('standingOk.liveAccount', { venue })
  const value: Allows = about ?? ok?.lasts ?? 'once'

  const pick = (next: Allows) => {
    setAbout(null)
    if (next === ok?.lasts) return
    if (next === 'once') onTakeBack(what)
    else if (mode === 'paper') void onAllow(what, next)
    else setAbout(next)
  }

  return (
    <SettingsRow
      title={title}
      description={
        ok
          ? lastsSentence(ok.lasts, mode, venue, t)
          : t('standingOk.asksEachTime')
      }
      below={
        <>
          <Segments
            className="mt-2.5"
            label={title}
            value={value}
            options={[
              { value: 'once', label: t('standingOk.asks') },
              ...LASTS.map((it) => ({ value: it, label: lastsLabel(it, t) })),
            ]}
            onChange={pick}
          />
          {about ? (
            <div className="mt-3 max-w-[420px]">
              <p className="text-[13.5px] leading-[1.42] text-pretty">
                {lastsSentence(about, mode, venue, t)} {t('standingOk.careful')}
              </p>
              <div className="mt-3 grid grid-cols-[auto_1fr] items-start gap-2">
                <SettingsButton
                  className="h-[46px]"
                  onClick={() => setAbout(null)}
                >
                  {t('common.cancel')}
                </SettingsButton>
                <OrderButton
                  tone="paper"
                  label={t('standingOk.allowOn', { venue })}
                  sentLabel={t('standingOk.allowed')}
                  holdMs={tradeHoldMs(true)}
                  alwaysHold
                  hint={t('standingOk.hold')}
                  onConfirm={() => onAllow(what, about)}
                  onDone={() => setAbout(null)}
                />
              </div>
            </div>
          ) : null}
        </>
      }
    />
  )
}
