// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** Everything about one account, and the way out of it. */
import { useState } from 'react'
import { Link } from '@tanstack/react-router'
import { ArrowRight, Unlink } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
import { Button } from '@pairlens/ui/components/ui/button'

import { AccountLogo, venueName } from './account-look'
import {
  AccountClosed,
  CopyAddress,
  KeyDays,
  TakenOver,
  useSilence,
  useTakenOver,
} from './account-parts'
import { EntitySelect } from './entity-select'
import type { ReactNode } from 'react'
import type { Account } from '@/lib/accounts/account-values'
import type { AccountsView } from '@/hooks/use-accounts'
import type { ExchangeCredential } from '@/stores/credentials-store'
import type { CryptoWallet } from '@/stores/wallets-store'
import { tradeRefFor } from '@/lib/accounts/account-links'
import { money } from '@/lib/accounts/account-money'
import { maskedKey } from '@/lib/accounts/account-values'
import { chartLinkProps } from '@/lib/market-ref/link'
import { CREDENTIAL_SCHEMAS } from '@/stores/credentials-store'

export function AccountDetail({
  account,
  credential,
  wallet,
  view,
  isBusy,
  onRemove,
  onEntityChange,
  onConnect,
  className,
}: {
  account: Account
  credential?: ExchangeCredential
  wallet?: CryptoWallet
  view: AccountsView
  isBusy: boolean
  onRemove: () => void
  onEntityChange: (entity: string) => void
  /** Starts connecting an account at another exchange. */
  onConnect: (market: string) => void
  className?: string
}) {
  const { t, i18n } = useTranslation()
  const venue = venueName(account.kind, account.venue)
  const entity = credential && CREDENTIAL_SCHEMAS[credential.market]?.entity
  const trade = tradeRefFor(account)
  const silent = useSilence(account)
  const takenOver = useTakenOver(credential)

  return (
    <section
      aria-label={account.label}
      className={cn(
        'flex min-w-0 flex-col rounded-board bg-card p-[18px]',
        className,
      )}
    >
      <div className="flex items-start justify-between">
        <AccountLogo kind={account.kind} venue={account.venue} size={56} />
        <span
          className={cn(
            'inline-flex h-[26px] items-center rounded-pick px-2.5 text-[12.5px] font-semibold',
            account.paper
              ? 'bg-solid text-solid-foreground'
              : 'bg-up-fill text-(--money-ink)',
          )}
        >
          {account.paper ? t('accounts.paper') : t('accounts.live')}
        </span>
      </div>
      <h2 className="mt-3.5 pb-0.5 font-display text-[34px] leading-[0.98] font-bold tracking-[-0.055em] wrap-anywhere">
        {account.label}
      </h2>
      {venue !== account.label && (
        <p className="mt-[5px] text-[15px] text-quiet">{venue}</p>
      )}
      <p className="mt-[18px] mb-4 font-display text-[42px] leading-none font-semibold tracking-[-0.055em] tabular-nums">
        {account.heard ? money(view.symbol, account.usd * view.rate) : '--'}
      </p>

      <dl className="grid text-sm">
        {wallet ? (
          <Row label={t('accounts.addressLabel')}>
            <CopyAddress address={wallet.address} />
          </Row>
        ) : (
          <Row label={t('accounts.apiKeyLabel')}>
            <span className="font-mono text-[13px]">
              {maskedKey(credential?.apiKey ?? '') || '--'}
            </span>
          </Row>
        )}
        <Row label={t('accounts.keptLabel')}>{t('accounts.keptValue')}</Row>
        <Row label={t('accounts.addedLabel')}>
          {account.createdAt > 0
            ? new Date(account.createdAt).toLocaleDateString(i18n.language, {
                month: 'short',
                day: 'numeric',
                year: 'numeric',
              })
            : t('accounts.unknownDate')}
        </Row>
        {entity && (
          // Editable in place. The only sign of a wrong one is the venue
          // saying that the key does not exist, and the way out of that must
          // not be to remove the account and start over.
          <Row label={t('accounts.entityLabel', { venue })}>
            <EntitySelect
              brief
              size="sm"
              align="end"
              aria-label={t('accounts.entityLabel', { venue })}
              className="-mr-1 bg-raised pr-2 pl-2.5 text-[13px]"
              options={entity.options}
              value={credential.entity ?? ''}
              disabled={isBusy}
              onChange={onEntityChange}
            />
          </Row>
        )}
      </dl>

      {credential && <KeyDays credential={credential} venue={venue} />}
      {credential && (
        <AccountClosed credential={credential} className="py-3 text-[13px]" />
      )}
      {takenOver ? (
        <TakenOver
          venue={venue}
          takenOver={takenOver}
          className="pt-3 text-[13px]"
        />
      ) : (
        silent && (
          <p className="border-t border-(--pane-rule) pt-3 text-[13px] leading-[1.4] text-quiet">
            {wallet ? t('accounts.walletSilent') : t('accounts.keySilent')}
          </p>
        )
      )}

      <div className="mt-auto grid gap-2 pt-6">
        {takenOver && !takenOver.connected ? (
          <Button
            size="lg"
            className="h-11 text-[15px]"
            onClick={() => onConnect(takenOver.by)}
          >
            {t('layout.paneCredentials.connectAction', {
              venue: venueName('exchange', takenOver.by),
            })}
            <ArrowRight className="size-[17px]" aria-hidden />
          </Button>
        ) : (
          <Button
            size="lg"
            className="h-11 text-[15px]"
            nativeButton={false}
            render={
              trade ? <Link {...chartLinkProps(trade)} /> : <Link to="/" />
            }
          >
            {t('accounts.tradeOn', { venue })}
            <ArrowRight className="size-[17px]" aria-hidden />
          </Button>
        )}
        <Disconnect
          key={account.id}
          warning={
            wallet
              ? t('accounts.removeWalletBody')
              : t('accounts.disconnectBody', { venue })
          }
          isBusy={isBusy}
          onRemove={onRemove}
        />
      </div>
    </section>
  )
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-h-[42px] items-center justify-between gap-2 border-t border-(--pane-rule)">
      <dt className="shrink-0 text-quiet">{label}</dt>
      <dd className="min-w-0 text-right font-medium">{children}</dd>
    </div>
  )
}

/** One quiet button, and a second look before the key is gone. */
function Disconnect({
  warning,
  isBusy,
  onRemove,
}: {
  warning: string
  isBusy: boolean
  onRemove: () => void
}) {
  const { t } = useTranslation()
  const [asking, setAsking] = useState(false)

  if (!asking) {
    return (
      <Button
        variant="ghost"
        size="lg"
        disabled={isBusy}
        onClick={() => setAsking(true)}
        className="text-quiet"
      >
        <Unlink className="size-4" aria-hidden />
        {t('accounts.disconnect')}
      </Button>
    )
  }
  return (
    <div className="grid gap-2">
      <p className="text-center text-[13px] leading-[1.4] text-quiet">
        {warning}
      </p>
      <div className="grid grid-cols-2 gap-1.5">
        <Button
          variant="secondary"
          size="lg"
          autoFocus
          disabled={isBusy}
          onClick={() => setAsking(false)}
        >
          {t('accounts.keep')}
        </Button>
        <Button
          variant="destructive"
          size="lg"
          disabled={isBusy}
          onClick={onRemove}
        >
          {t('accounts.remove')}
        </Button>
      </div>
    </div>
  )
}
