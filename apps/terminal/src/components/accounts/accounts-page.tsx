// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearch } from '@tanstack/react-router'
import { CircleDot, KeyRound, Plus, TriangleAlert, Wallet } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
import { Button } from '@pairlens/ui/components/ui/button'

import { AccountDetail } from './account-detail'
import { AccountLogo, PAPER_FILL, venueName } from './account-look'
import { AccountsEmpty } from './accounts-empty'
import { AccountsHoldings } from './accounts-holdings'
import { AccountsMap } from './accounts-map'
import { AccountsTotal } from './accounts-total'
import { ConnectDialogs } from './connect-dialogs'
import { OpenAccountStrip, useOpenableVenues } from './create-account-links'
import { LocalOnlyBadge } from './local-only-badge'
import type { LucideIcon } from 'lucide-react'
import type { AccountDoor } from './accounts-empty'
import type { Account } from '@/lib/accounts/account-values'
import type { AccountsView } from '@/hooks/use-accounts'
import { HEADER_CHIP, HEADER_GROUP } from '@/components/chrome/header-chrome'
import { PAGE_FRAME } from '@/components/chrome/page-chrome'
import { PageTab } from '@/components/chrome/page-tab'
import { markSectionTourSeen } from '@/components/onboarding/use-section-tour'
import { PageHeader } from '@/components/page-header'
import { useAccounts } from '@/hooks/use-accounts'
import { useConnectWizardState } from '@/hooks/use-connect-wizard-state'
import { money } from '@/lib/accounts/account-money'
import { track } from '@/lib/analytics-events'
import { DEX_CHAINS } from '@/lib/dex/chain-catalog'
import { toast } from '@/lib/messages'
import { useCredentialsStore } from '@/stores/credentials-store'
import { useWalletsStore } from '@/stores/wallets-store'

const why = (error: unknown, otherwise: string): string =>
  error instanceof Error ? error.message : otherwise

export function AccountsPage() {
  const { t } = useTranslation()
  const view = useAccounts()
  const {
    credentials,
    loaded,
    sealed,
    status: credentialsStatus,
    reload,
    removeCredential,
    updateCredentialEntity,
  } = useCredentialsStore()
  const { wallets, removeWallet } = useWalletsStore()

  /**
   * The whole connect flow, the vault gate in front of it included, and the
   * loading of both stores. Shared with the phone's connect overlay, which is
   * the point: a second copy is how the gate ends up guarding one surface and
   * not the other. This page owns only what it shows.
   */
  const flow = useConnectWizardState()
  const {
    openForChain,
    openForMarket,
    openTypePicker,
    openWizard,
    availableChains,
    exchangeSchemaMarkets,
    brokerSchemaMarkets,
  } = flow

  const [picked, setPicked] = useState<string | null>(null)
  const [scope, setScope] = useState<'all' | 'one'>('all')
  const [removing, setRemoving] = useState(false)

  // Deep link: /accounts?connect=<market> or ?connectChain=<chain> opens that
  // venue's connect flow directly. The trade ticket's connect gate sends users
  // here, so they land in the form for the venue they were looking at instead
  // of having to find it again. `?add=true` opens the type picker instead (the
  // Get started card, which has no venue in mind). Consumed once and stripped
  // from the URL: a refresh or a back-nav shouldn't reopen a dialog the user
  // just closed.
  const {
    connect: connectMarket,
    connectChain,
    add: connectStart,
  } = useSearch({
    from: '/_terminal/accounts',
  })
  const navigate = useNavigate()
  const deepLinkConsumed = useRef(false)
  useEffect(() => {
    if (deepLinkConsumed.current) return
    if (!connectMarket && !connectChain && !connectStart) return
    deepLinkConsumed.current = true
    // The visitor came to connect, which is what the Accounts tip introduces.
    // Left pending, it opens over the connect dialog and, under that modal,
    // cannot be clicked away.
    markSectionTourSeen('accounts')
    void navigate({ to: '/accounts', search: {}, replace: true })
    if (connectChain) openForChain(connectChain)
    else if (connectMarket) openForMarket(connectMarket)
    else openTypePicker()
  }, [
    connectMarket,
    connectChain,
    connectStart,
    navigate,
    openForChain,
    openForMarket,
    openTypePicker,
  ])

  const connectedMarkets = useMemo(
    () => new Set(credentials.map((c) => c.market)),
    [credentials],
  )
  // Venues the user could open a new account with. The FULL catalogue, not the
  // connectable one: signing up at a venue this build can't reach and
  // finishing on the desktop app is a real path.
  const openable = useOpenableVenues(
    flow.allExchangeSchemaMarkets,
    connectedMarkets,
  )

  const { accounts } = view
  const real = useMemo(() => accounts.filter((a) => !a.paper), [accounts])
  const paper = useMemo(() => accounts.filter((a) => a.paper), [accounts])
  // With nothing but practice accounts, those are the page.
  const onlyPaper = real.length === 0
  const main = onlyPaper ? paper : real
  const selected =
    accounts.find((account) => account.id === picked) ?? accounts.at(0)

  const select = (id: string) => {
    setPicked(id)
    setScope('one')
  }

  const remove = async (account: Account) => {
    setRemoving(true)
    try {
      if (account.kind === 'wallet') {
        await removeWallet(account.id)
        toast.success(t('accounts.walletRemovedFeedback'))
      } else {
        await removeCredential(account.id)
        track('venue_disconnected', { venue: account.venue })
        toast.success(t('accounts.accountRemovedFeedback'))
      }
      setPicked(null)
      setScope('all')
    } catch (error) {
      toast.error(
        why(
          error,
          account.kind === 'wallet'
            ? t('accounts.walletRemoveFailed')
            : t('accounts.accountRemoveFailed'),
        ),
      )
    } finally {
      setRemoving(false)
    }
  }

  /**
   * Move a connected account to a different regional entity (OKX today). The
   * store persists before it publishes and the connector re-provisions off the
   * new value, so this takes effect on the next order without a reload.
   */
  const changeEntity = async (id: string, entity: string) => {
    setRemoving(true)
    try {
      await updateCredentialEntity(id, entity)
      toast.success(t('accounts.accountEntityUpdatedFeedback'))
    } catch (error) {
      toast.error(why(error, t('accounts.accountEntityUpdateFailed')))
    } finally {
      setRemoving(false)
    }
  }

  // A read that FAILED is not an empty account list either. `error` empties the
  // store for a reason that has nothing to do with the user's keys (a keychain
  // that would not answer, one corrupted slot) and it deserves its own answer
  // rather than the sealed one, because unlocking is not what fixes it.
  const readFailed = credentialsStatus === 'error'

  // A sealed vault must never present the first-run page: "Trade with your own
  // keys" in front of somebody who already has keys is how a user ends up
  // re-entering credentials on top of a vault they can't open.
  const firstRun = accounts.length === 0 && !sealed && !readFailed

  const doors: Array<AccountDoor> = [
    {
      kind: 'exchange',
      title: t('accounts.typeExchange'),
      description: t('accounts.typeExchangeDesc'),
      action: t('accounts.connectExchange'),
      logos: exchangeSchemaMarkets,
      onOpen: () => openWizard('exchange'),
    },
    {
      kind: 'wallet',
      title: t('accounts.typeCrypto'),
      description: t('accounts.typeCryptoDesc'),
      action: t('accounts.addWallet'),
      // One key signs on every chain of its family, so the door shows chains.
      logos: DEX_CHAINS.filter((chain) =>
        availableChains.includes(chain.walletChain),
      ).map((chain) => (chain.market === 'jupiter' ? 'solana' : chain.market)),
      onOpen: () => openForChain(),
    },
    {
      kind: 'broker',
      title: t('accounts.typeBroker'),
      description: t('accounts.typeBrokerDesc'),
      action: t('accounts.connectBroker'),
      logos: brokerSchemaMarkets,
      onOpen: () => openWizard('broker'),
    },
  ]

  return (
    <main className={PAGE_FRAME}>
      <PageHeader
        actions={
          <div className={HEADER_GROUP}>
            <LocalOnlyBadge />
            {!firstRun && doors.some((door) => door.logos.length > 0) && (
              <button
                type="button"
                className={HEADER_CHIP}
                onClick={openTypePicker}
              >
                <Plus className="size-4" strokeWidth={2.25} aria-hidden />
                {t('accounts.connect')}
              </button>
            )}
          </div>
        }
      >
        <PageTab section="accounts" icon={Wallet}>
          {t('accounts.pageTitle')}
        </PageTab>
      </PageHeader>

      <ConnectDialogs
        flow={flow}
        onSeeAccount={(id) => {
          setPicked(id)
          setScope('all')
        }}
      />

      <div className="min-h-0 flex-1 overflow-y-auto pr-2.5 pb-2.5">
        {loaded && (
          <div className="flex min-h-full flex-col gap-2.5">
            {sealed && (
              <Notice
                icon={KeyRound}
                title={t('accounts.sealedTitle')}
                text={t('accounts.sealedBody')}
                action={t('security.vault.sealedBannerAction')}
                onAction={() => flow.setUnlockOpen(true)}
              />
            )}
            {readFailed && (
              <Notice
                icon={TriangleAlert}
                title={t('accounts.unreadableTitle')}
                text={t('accounts.unreadableBody')}
                action={t('common.retry')}
                onAction={() => void reload()}
              />
            )}

            {firstRun && <AccountsEmpty doors={doors} />}

            {selected && (
              <div className="grid flex-1 gap-2.5 min-[1100px]:grid-cols-[minmax(0,1fr)_340px] min-[2200px]:grid-cols-[minmax(0,1fr)_420px]">
                <div className="flex min-w-0 flex-col gap-2.5 min-[2200px]:grid min-[2200px]:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] min-[2200px]:grid-rows-[auto_minmax(0,1fr)]">
                  <div className="min-[2200px]:col-span-2">
                    <AccountsTotal
                      accounts={main}
                      paper={onlyPaper}
                      view={view}
                    />
                  </div>
                  <AccountsMap
                    accounts={main}
                    selected={selected.id}
                    onSelect={select}
                    view={view}
                  />
                  <AccountsHoldings
                    accounts={main}
                    selected={selected}
                    scope={scope}
                    onScope={setScope}
                    view={view}
                    className="flex-1"
                  />
                </div>
                <aside className="flex min-w-0 flex-col gap-2.5">
                  <AccountDetail
                    account={selected}
                    credential={credentials.find((c) => c.id === selected.id)}
                    wallet={wallets.find((w) => w.id === selected.id)}
                    view={view}
                    isBusy={removing}
                    onRemove={() => void remove(selected)}
                    onEntityChange={(entity) =>
                      void changeEntity(selected.id, entity)
                    }
                    onConnect={openForMarket}
                    className="flex-1"
                  />
                  {!onlyPaper && paper.length > 0 && (
                    <PaperAccounts
                      accounts={paper}
                      selected={selected.id}
                      onSelect={select}
                      view={view}
                    />
                  )}
                </aside>
              </div>
            )}

            {!sealed && !readFailed && (
              <OpenAccountStrip
                venues={openable}
                onSeeAll={() => openWizard('exchange')}
              />
            )}
          </div>
        )}
      </div>
    </main>
  )
}

/**
 * The accounts are there and cannot be shown. Cream, because it waits for you.
 */
function Notice({
  icon: Icon,
  title,
  text,
  action,
  onAction,
}: {
  icon: LucideIcon
  title: string
  text: string
  action: string
  onAction: () => void
}) {
  return (
    <section
      className={cn(
        'flex min-h-[340px] flex-1 flex-col justify-between gap-10 rounded-board p-9 max-sm:p-6',
        PAPER_FILL,
      )}
    >
      <Icon className="size-14 shrink-0" strokeWidth={1.75} aria-hidden />
      <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-6">
        <div className="min-w-0">
          <h1 className="max-w-[11ch] font-display text-[clamp(48px,6.4vw,90px)] leading-[0.88] font-bold tracking-[-0.065em]">
            {title}
          </h1>
          <p className="mt-5 max-w-[46ch] text-base leading-[1.45] font-medium">
            {text}
          </p>
        </div>
        <Button
          size="lg"
          className="h-14 rounded-2xl bg-solid-foreground px-7 text-lg text-solid"
          onClick={onAction}
        >
          {action}
        </Button>
      </div>
    </section>
  )
}

/** Practice accounts, next to the real ones and never added to them. */
function PaperAccounts({
  accounts,
  selected,
  onSelect,
  view,
}: {
  accounts: Array<Account>
  selected: string
  onSelect: (id: string) => void
  view: AccountsView
}) {
  const { t } = useTranslation()
  const value = (account: Account) =>
    account.heard ? money(view.symbol, account.usd * view.rate, 0) : '--'

  return (
    <section
      aria-label={t('accounts.paper')}
      className={cn('shrink-0 rounded-board p-2', PAPER_FILL)}
    >
      <h2 className="flex items-center gap-3 px-2.5 pt-2 font-display text-[19px] leading-[1.05] font-semibold tracking-[-0.04em]">
        <CircleDot className="size-5" strokeWidth={2.25} aria-hidden />
        {t('accounts.paper')}
      </h2>
      <ul className={cn('mt-1.5', accounts.length > 1 && 'mt-2.5')}>
        {accounts.map((account) => (
          <li key={account.id}>
            <button
              type="button"
              aria-pressed={account.id === selected}
              onClick={() => onSelect(account.id)}
              className="grid w-full cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 rounded-chip px-2.5 py-1.5 text-left outline-hidden transition-colors hover:bg-[color-mix(in_oklab,currentColor_9%,transparent)] focus-visible:ring-2 focus-visible:ring-current aria-pressed:bg-[color-mix(in_oklab,currentColor_9%,transparent)]"
            >
              {accounts.length > 1 ? (
                <>
                  <span className="flex min-w-0 items-center gap-2 text-sm font-semibold">
                    <AccountLogo
                      kind={account.kind}
                      venue={account.venue}
                      size={22}
                    />
                    <span className="truncate">{account.label}</span>
                  </span>
                  <span className="font-display text-lg font-bold tracking-[-0.04em] tabular-nums">
                    {value(account)}
                  </span>
                </>
              ) : (
                <>
                  <span className="col-span-2 font-display text-[34px] leading-none font-bold tracking-[-0.055em] tabular-nums">
                    {value(account)}
                  </span>
                  <span className="col-span-2 mt-1.5 text-[13px]">
                    {venueName(account.kind, account.venue)}.{' '}
                    {t('accounts.paperDescription')}
                  </span>
                </>
              )}
            </button>
          </li>
        ))}
      </ul>
      {accounts.length > 1 && (
        <p className="px-2.5 pt-1 pb-2 text-[13px]">
          {t('accounts.paperDescription')}
        </p>
      )}
    </section>
  )
}
