// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * One connected account: what is in it, its name, what it may do here, and
 * the way out of it.
 *
 * It opens out of its own tile in Settings and keeps the tile's colour: gold
 * for an exchange, iris for a wallet, green for a broker, cream for paper.
 *
 * Everything routes through the stores the Accounts page uses, which keeps the
 * keychain and the vault behind one writer. A rename persists BEFORE it
 * publishes, so a sealed vault (which throws on write) surfaces as a failure
 * instead of a name that changed on screen and nowhere else.
 *
 * SEALED IS NOT EMPTY. A locked vault empties the list in memory, so looking
 * the account up finds nothing, and "this account is gone" over keys that are
 * still on disk is the one lie this screen must not tell. Sealed comes first.
 */
import { memo, useCallback, useEffect, useState } from 'react'
import { ArrowLeftRight, Eye, Monitor, Unlink } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
import { priceEms } from '../lib/price-width'
import { useValuedAccounts } from '../lib/use-valued-accounts'
import { useAccountPermission } from '../lib/venue-permission'
import { AskSheet } from '../primitives/ask-sheet'
import { FactRow, FactRows } from '../primitives/fact-rows'
import { FullScreenOverlay } from '../primitives/full-screen-overlay'
import { NameField } from '../primitives/name-field'
import { BigButton } from '../primitives/phone-kit'
import { ScreenNote } from '../primitives/screen-note'
import type { CSSProperties } from 'react'
import type { VenueTradePermission } from '../lib/venue-permission'
import type { ValuedAccounts } from '../lib/use-valued-accounts'
import type { MobileOverlay } from '../mobile-focus-context'
import type { Account } from '@/lib/accounts/account-values'
import {
  AccountLogo,
  accountFill,
  venueName,
} from '@/components/accounts/account-look'
import {
  AccountClosed,
  CopyAddress,
  KeyDays,
  TakenOver,
  useSilence,
  useTakenOver,
} from '@/components/accounts/account-parts'
import { EntitySelect } from '@/components/accounts/entity-select'
import { StoredLocallyDisclosure } from '@/components/accounts/stored-locally-disclosure'
import { VaultUnlockDialog } from '@/components/security/vault-unlock-dialog'
import { money } from '@/lib/accounts/account-money'
import { maskedKey } from '@/lib/accounts/account-values'
import { track } from '@/lib/analytics-events'
import { haptic } from '@/lib/haptics'
import { toast } from '@/lib/messages'
import { isVaultSealed } from '@/lib/security/vault/vault-errors'
import {
  CREDENTIAL_SCHEMAS,
  useCredentialsStore,
} from '@/stores/credentials-store'
import { useWalletsStore } from '@/stores/wallets-store'

export default memo(function AccountDetailScreen({
  overlay,
  onClose,
}: {
  overlay: Extract<MobileOverlay, { kind: 'accountDetail' }>
  onClose: () => void
}) {
  const { t } = useTranslation()
  const sealed = useCredentialsStore((s) => s.sealed)
  const loadCredentials = useCredentialsStore((s) => s.load)
  const loadWallets = useWalletsStore((s) => s.load)
  const valued = useValuedAccounts()
  const account = [...valued.real, ...valued.paper].find(
    ({ id }) => id === overlay.credentialId,
  )
  const [unlockOpen, setUnlockOpen] = useState(false)

  useEffect(() => {
    void loadCredentials()
    void loadWallets()
  }, [loadCredentials, loadWallets])

  if (account) {
    return (
      <FullScreenOverlay onBack={onClose} quietTitle title={account.label}>
        <OneAccount account={account} onClose={onClose} view={valued} />
      </FullScreenOverlay>
    )
  }

  const title = t(
    sealed ? 'mobile.accounts.sealedTitle' : 'mobile.accounts.missingTitle',
  )
  return (
    <FullScreenOverlay onBack={onClose} quietTitle title={title}>
      <div className="px-4">
        {sealed ? (
          <ScreenNote
            action={t('security.vault.sealedBannerAction')}
            body={t('accounts.vaultSealedBody')}
            onAction={() => setUnlockOpen(true)}
            title={title}
          />
        ) : (
          <ScreenNote body={t('mobile.accounts.missingBody')} title={title} />
        )}
      </div>
      <VaultUnlockDialog onOpenChange={setUnlockOpen} open={unlockOpen} />
    </FullScreenOverlay>
  )
})

function OneAccount({
  account,
  view,
  onClose,
}: {
  account: Account
  view: ValuedAccounts
  onClose: () => void
}) {
  const { t, i18n } = useTranslation()
  const { id, kind, paper } = account
  const credential = useCredentialsStore((s) =>
    s.credentials.find((c) => c.id === id),
  )
  const wallet = useWalletsStore((s) => s.wallets.find((w) => w.id === id))
  const updateEntity = useCredentialsStore((s) => s.updateCredentialEntity)
  const removeCredential = useCredentialsStore((s) => s.removeCredential)
  const removeWallet = useWalletsStore((s) => s.removeWallet)
  const silent = useSilence(account)
  const takenOver = useTakenOver(credential)
  const [asking, setAsking] = useState(false)
  const [unlockOpen, setUnlockOpen] = useState(false)
  const [moving, setMoving] = useState(false)

  const venue = venueName(kind, account.venue)
  const entity = credential && CREDENTIAL_SCHEMAS[credential.market]?.entity

  /**
   * A vault that locks DURING the session leaves the list in memory on
   * purpose, so this screen can stand here whole over a vault that will refuse
   * the next write. That means "unlock", not "that didn't work".
   */
  const reportFailure = useCallback(
    (error: unknown, titleKey: string) => {
      if (isVaultSealed(error)) {
        setUnlockOpen(true)
        return
      }
      toast.error(t(titleKey), {
        description:
          error instanceof Error ? error.message : t('common.unknownError'),
      })
    },
    [t],
  )

  const moveEntity = async (next: string) => {
    setMoving(true)
    try {
      await updateEntity(id, next)
      toast.success(t('accounts.accountEntityUpdatedFeedback'))
    } catch (error) {
      reportFailure(error, 'accounts.accountEntityUpdateFailed')
    } finally {
      setMoving(false)
    }
  }

  const disconnect = () => {
    // Leave FIRST, wait after: the store publishes the removal before its
    // keychain work, which would unmount this screen on the spot and flash
    // "not connected" on the way out. The outcome reports through a message,
    // which outlives the screen.
    haptic('impact')
    setAsking(false)
    onClose()
    const gone = wallet
      ? removeWallet(id).then(() => {
          toast.success(t('accounts.walletRemovedFeedback'))
        })
      : removeCredential(id).then(() => {
          track('venue_disconnected', { venue: account.venue })
          toast.success(t('accounts.accountRemovedFeedback'))
        })
    gone.catch((error: unknown) => {
      toast.error(
        t(
          wallet
            ? 'accounts.walletRemoveFailed'
            : 'accounts.accountRemoveFailed',
        ),
        {
          description:
            error instanceof Error ? error.message : t('common.unknownError'),
        },
      )
    })
  }

  return (
    <div className="px-3">
      <AccountCard account={account} venue={venue} view={view} />

      <div className="px-1">
        {credential ? (
          <Rename id={id} label={credential.label} onFailure={reportFailure} />
        ) : null}
        {takenOver ? null : <Permission account={account} venue={venue} />}

        <div className="mt-2">
          <FactRows>
            <FactRow name={t('mobile.accounts.modeLabel')}>
              {t(paper ? 'accounts.paper' : 'accounts.live')}
            </FactRow>
            {wallet ? (
              <FactRow name={t('accounts.addressLabel')}>
                <CopyAddress address={wallet.address} />
              </FactRow>
            ) : credential?.apiKey ? (
              <FactRow name={t('mobile.accounts.apiKeyLabel')}>
                <span className="font-mono text-sm">
                  {maskedKey(credential.apiKey)}
                </span>
              </FactRow>
            ) : null}
            <FactRow name={t('mobile.accounts.connectedLabel')}>
              {account.createdAt > 0
                ? new Date(account.createdAt).toLocaleDateString(
                    i18n.language,
                    { day: 'numeric', month: 'short', year: 'numeric' },
                  )
                : t('accounts.unknownDate')}
            </FactRow>
            {entity ? (
              // The only sign of a wrong one is the venue saying that the key
              // does not exist, so the way out of that is here.
              <FactRow name={t('accounts.entityLabel', { venue })}>
                <EntitySelect
                  align="end"
                  aria-label={t('accounts.entityLabel', { venue })}
                  brief
                  className="h-11 bg-raised pr-2.5 pl-3.5 text-[15px]"
                  disabled={moving}
                  onChange={(next) => void moveEntity(next)}
                  options={entity.options}
                  value={credential.entity ?? ''}
                />
              </FactRow>
            ) : null}
          </FactRows>
        </div>
        {credential ? <KeyDays credential={credential} venue={venue} /> : null}
        {credential ? (
          <AccountClosed className="py-3 text-sm" credential={credential} />
        ) : null}
        {takenOver ? (
          <TakenOver
            className="py-3 text-sm"
            takenOver={takenOver}
            venue={venue}
          />
        ) : silent ? (
          <p className="border-t border-(--pane-rule) py-3 text-sm leading-[1.4] text-quiet">
            {t(wallet ? 'accounts.walletSilent' : 'accounts.keySilent')}
          </p>
        ) : null}

        <div className="mt-2 mb-4">
          <StoredLocallyDisclosure />
        </div>
        <BigButton
          className="bg-card text-down-text"
          onClick={() => setAsking(true)}
        >
          <Unlink aria-hidden className="size-[19px]" />
          {t('accounts.disconnect')}
        </BigButton>
      </div>

      <AskSheet
        body={t(
          wallet
            ? 'accounts.removeWalletBody'
            : 'mobile.accounts.disconnectBody',
        )}
        danger
        no={t('accounts.keep')}
        onOpenChange={setAsking}
        onYes={disconnect}
        open={asking}
        title={t('mobile.accounts.disconnectTitle', { label: account.label })}
        yes={t('accounts.disconnect')}
      />
      <VaultUnlockDialog onOpenChange={setUnlockOpen} open={unlockOpen} />
    </div>
  )
}

const KIND = {
  exchange: 'accounts.typeExchange',
  wallet: 'accounts.typeCrypto',
  broker: 'accounts.typeBroker',
} as const

/** The tile you pressed, whole. */
function AccountCard({
  account,
  venue,
  view,
}: {
  account: Account
  venue: string
  view: ValuedAccounts
}) {
  const { t } = useTranslation()
  const value =
    account.heard && view.rate !== null
      ? money(view.symbol, account.usd * view.rate, 0)
      : '--'
  return (
    <section
      className={cn(
        'flex h-[226px] flex-col justify-between rounded-[24px] p-[18px]',
        accountFill(account),
      )}
    >
      <div className="flex items-center gap-2.5 text-[15px] font-semibold">
        <AccountLogo kind={account.kind} size={40} venue={account.venue} />
        <span className="min-w-0 flex-1 truncate">
          {venue === account.label ? t(KIND[account.kind]) : venue}
        </span>
        <span
          className={cn(
            'rounded-chip px-3 py-1.5 text-sm',
            account.paper
              ? 'bg-solid-foreground text-solid'
              : 'bg-ink text-cream',
          )}
        >
          {t(account.paper ? 'accounts.paper' : 'accounts.live')}
        </span>
      </div>
      <div className="@container min-w-0">
        <h3 className="truncate pb-1 font-display text-[25px] leading-none font-semibold tracking-[-0.05em]">
          {account.label}
        </h3>
        <p
          className="-ml-0.5 font-display text-[min(72px,calc(100cqw/var(--ems)))] leading-[0.9] font-bold tracking-[-0.07em] tabular-nums"
          style={{ '--ems': priceEms(value) } as CSSProperties}
        >
          {value}
        </p>
      </div>
    </section>
  )
}

function Rename({
  id,
  label,
  onFailure,
}: {
  id: string
  label: string
  onFailure: (error: unknown, titleKey: string) => void
}) {
  const { t } = useTranslation()
  const renameCredential = useCredentialsStore((s) => s.renameCredential)
  const [name, setName] = useState(label)
  const [saving, setSaving] = useState(false)
  // Another window may have renamed the same key.
  useEffect(() => setName(label), [label])

  const typed = name.trim()
  const save = async () => {
    setSaving(true)
    try {
      await renameCredential(id, typed)
      haptic('success')
      toast.success(t('mobile.accounts.renameSaved'))
    } catch (error) {
      // Nothing moved, so the field says what is stored.
      setName(label)
      onFailure(error, 'mobile.accounts.renameFailed')
    } finally {
      setSaving(false)
    }
  }

  return (
    <NameField
      canSave={!saving && typed.length > 0 && typed !== label}
      className="mt-[18px]"
      label={t('accounts.name')}
      onChange={setName}
      onSave={() => void save()}
      saving={saving}
      value={name}
    />
  )
}

const PERMISSION = {
  trade: {
    icon: ArrowLeftRight,
    fill: 'bg-up-fill text-(--money-ink)',
    title: 'mobile.accounts.canTrade',
    body: 'mobile.accounts.canTradeHint',
  },
  read: {
    icon: Eye,
    fill: 'bg-raised',
    title: 'mobile.accounts.readOnlyTitle',
    body: 'mobile.accounts.readOnlyHint',
  },
  none: {
    icon: Monitor,
    fill: 'bg-raised',
    title: 'mobile.accounts.unavailableTitle',
    body: 'mobile.accounts.unavailableBody',
  },
} as const satisfies Record<VenueTradePermission, object>

/**
 * What this key can do, in a sentence. "Read-only" on its own reads as a
 * fault, and sends people looking for a switch that is not theirs to flip.
 */
function Permission({ account, venue }: { account: Account; venue: string }) {
  const { t } = useTranslation()
  const {
    icon: Icon,
    fill,
    title,
    body,
  } = PERMISSION[useAccountPermission(account)]
  return (
    <section className="mt-4 flex gap-3.5 rounded-[18px] bg-card p-4">
      <span
        className={cn(
          'flex size-11 shrink-0 items-center justify-center rounded-[14px]',
          fill,
        )}
      >
        <Icon aria-hidden className="size-[22px] stroke-[2.25]" />
      </span>
      <div className="min-w-0">
        <h3 className="font-display text-xl leading-[1.1] font-semibold tracking-[-0.04em]">
          {t(title)}
        </h3>
        <p className="mt-1.5 text-sm leading-[1.4] text-quiet">
          {t(body, { venue })}
        </p>
      </div>
    </section>
  )
}
