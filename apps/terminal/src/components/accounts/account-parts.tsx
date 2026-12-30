// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** The pieces that one account shows on a computer and on the phone alike. */
import { useEffect, useState } from 'react'
import { Check, Copy } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'

import { AccountLogo, venueName } from './account-look'
import type { Account } from '@/lib/accounts/account-values'
import type { ExchangeCredential } from '@/stores/credentials-store'
import { useClosedHere } from '@/hooks/use-closed-here'
import { maskedKey } from '@/lib/accounts/account-values'
import { sayClosed } from '@/lib/venues/closed-here'
import {
  CREDENTIAL_SCHEMAS,
  getExpiryStatus,
  useCredentialsStore,
} from '@/stores/credentials-store'

/** How long a venue may take before an empty account is worth explaining. */
const ANSWER_MS = 12_000

/** The whole address is what you give somebody, so it copies whole. */
export function CopyAddress({ address }: { address: string }) {
  const { t } = useTranslation()
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), 1600)
    return () => clearTimeout(timer)
  }, [copied])

  return (
    <button
      type="button"
      title={address}
      aria-label={t('accounts.copyAddress')}
      onClick={() =>
        void navigator.clipboard.writeText(address).then(
          () => setCopied(true),
          () => undefined,
        )
      }
      className="-mr-1.5 inline-flex h-7 cursor-pointer items-center gap-2 rounded-pick px-1.5 font-mono text-[13px] outline-hidden transition-colors hover:bg-raised focus-visible:ring-2 focus-visible:ring-ring"
    >
      {maskedKey(address)}
      {copied ? (
        <Check className="size-3.5" aria-hidden />
      ) : (
        <Copy className="size-3.5 text-quiet" aria-hidden />
      )}
    </button>
  )
}

/** Keys that die when nobody uses them, with the days they have left. */
export function KeyDays({
  credential,
  venue,
}: {
  credential: ExchangeCredential
  venue: string
}) {
  const { t } = useTranslation()
  const expiry = getExpiryStatus(credential)
  if (!expiry) return null
  const { daysInactive, expired, warning } = expiry
  const limitDays = expiry.policy.days
  const tone = expired
    ? 'bg-destructive'
    : warning
      ? 'bg-caution'
      : 'bg-foreground'

  return (
    <div className="border-t border-(--pane-rule) pt-3 pb-3.5 text-[13.5px] leading-[1.35]">
      <p>
        {daysInactive === 0
          ? t('accounts.usedToday')
          : t('accounts.usedDaysAgo', { count: daysInactive })}
      </p>
      <div className="mt-[11px] flex gap-[3px]" aria-hidden>
        {Array.from({ length: limitDays }, (_, day) => (
          <i
            key={day}
            className={cn(
              'h-5 flex-1 rounded-[4px]',
              day <= daysInactive ? tone : 'bg-raised',
            )}
          />
        ))}
      </div>
      <p
        className={cn(
          'mt-[9px] flex gap-[7px] text-[12.5px]',
          expired
            ? 'text-destructive'
            : warning
              ? 'text-caution'
              : 'text-quiet',
        )}
      >
        <AccountLogo kind="exchange" venue={credential.market} size={18} />
        {expired
          ? t('accounts.keyExpiredWarning', { daysInactive, limitDays })
          : warning
            ? t('accounts.keyInactiveWarning', { daysInactive, limitDays })
            : t('accounts.keyLife', { venue, limitDays })}
      </p>
    </div>
  )
}

/**
 * A key that Pairlens has stopped using, and the exchange whose key does its
 * work now. `connected` when that one is here already, for the same money.
 */
export function useTakenOver(
  credential: ExchangeCredential | undefined,
): { by: string; connected: boolean } | null {
  const by = credential && CREDENTIAL_SCHEMAS[credential.market]?.takenOverBy
  const connected = useCredentialsStore((s) =>
    s.credentials.some((c) => c.market === by && c.mode === credential?.mode),
  )
  return by ? { by, connected } : null
}

/** What somebody with such a key does now. */
export function TakenOver({
  venue,
  takenOver: { by, connected },
  className,
}: {
  venue: string
  takenOver: { by: string; connected: boolean }
  className?: string
}) {
  const { t } = useTranslation()
  return (
    <p className={cn('border-t border-(--pane-rule) leading-[1.4]', className)}>
      {t(connected ? 'accounts.takenOverConnected' : 'accounts.takenOver', {
        venue,
        other: venueName('exchange', by),
      })}
    </p>
  )
}

/**
 * For an account that was there before the venue closed, or before somebody
 * moved. It stays, because what is in it has to be able to come out.
 */
export function AccountClosed({
  credential,
  className,
}: {
  credential: ExchangeCredential
  className?: string
}) {
  const { t } = useTranslation()
  const closed = useClosedHere(credential.market, credential.mode)
  if (!closed) return null
  return (
    <p className={cn('border-t border-(--pane-rule) leading-[1.4]', className)}>
      <b className="mb-1 block font-semibold">
        {t('venueClosed.title', { venue: closed.venue })}
      </b>
      {sayClosed(t, closed)} {t('venueClosed.stays')}
    </p>
  )
}

/** True once an account has said nothing for long enough to wonder why. */
export function useSilence(account: Account): boolean {
  const [waited, setWaited] = useState<string | null>(null)
  const { id, heard } = account
  useEffect(() => {
    if (heard) return
    const timer = setTimeout(() => setWaited(id), ANSWER_MS)
    return () => clearTimeout(timer)
  }, [heard, id])
  return !heard && waited === id
}
