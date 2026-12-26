// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Settings: who you are, your accounts, and every section, opened from the
 * person at the top right and never a tab.
 *
 * The sections come from `SETTINGS_NAV_GROUPS` and open `SettingsSectionBody`,
 * both of which the desktop's dialog uses too. So the phone reaches every
 * section the desktop reaches, in the same order and with the same visibility
 * rules, and one added tomorrow appears here without anyone remembering to.
 *
 * Accounts are the first thing on it and not a section of their own: what you
 * have connected is the first thing this screen answers. `/accounts` links
 * land here for the same reason.
 *
 * A section, an account and the profile open OVER the list, out of the block
 * that was pressed, and go back into it. The list stays where it was. Opened
 * from anywhere else, a section is the whole screen, and leaving it goes back
 * to where it was opened from.
 */
import { memo, useCallback, useEffect, useState } from 'react'
import { ArrowRight, ChevronRight, Plus, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { AppIcon } from '../install/install-film'
import { useInstallWay } from '../install/install-prompt'
import { startsEmpty } from '../install/install-way'
import { openFrom } from '../lib/open-from'
import { useValuedAccounts } from '../lib/use-valued-accounts'
import { useMobileActions } from '../mobile-focus-context'
import { FullScreenOverlay } from '../primitives/full-screen-overlay'
import { BLOCK_TITLE, BigButton } from '../primitives/phone-kit'
import { PRESS } from '../primitives/press'
import AccountDetailScreen from './account-detail-screen'
import DesktopExperienceScreen from './desktop-experience-screen'
import InstallScreen from './install-screen'
import {
  ProfileMark,
  ProfileScreen,
  useProfileIdentity,
} from './profile-screen'
import { AccountTiles } from './settings/account-tiles'
import { useSectionValues } from './settings/use-section-values'
import type { MouseEvent, ReactNode } from 'react'
import type { MobileOverlay } from '../mobile-focus-context'
import type { SettingsNavId } from '@/components/settings/settings-nav'
import {
  VISIBLE_SETTINGS_NAV_GROUPS,
  settingsSectionNameKey,
} from '@/components/settings/settings-nav'
import { SettingsSectionBody } from '@/components/settings/settings-section-body'
import { AccountLogo, PAPER_FILL } from '@/components/accounts/account-look'
import { StoredLocallyDisclosure } from '@/components/accounts/stored-locally-disclosure'
import { VaultUnlockDialog } from '@/components/security/vault-unlock-dialog'
import {
  CREDENTIAL_SCHEMAS,
  useCredentialsStore,
} from '@/stores/credentials-store'
import { useWalletsStore } from '@/stores/wallets-store'
import { isStandalone } from '@/lib/platform'
import { usePersistedState } from '@/hooks/use-persisted-state'
import { track } from '@/lib/analytics-events'

type Inside =
  { section: SettingsNavId } | { account: string } | { install: true }

export default memo(function SettingsScreen({
  overlay,
  onClose,
}: {
  overlay: Extract<MobileOverlay, { kind: 'settings' }>
  onClose: () => void
}) {
  // The accounts are not a section: they are the top of the list.
  return overlay.section && overlay.section !== 'accounts' ? (
    <Section onClose={onClose} section={overlay.section} />
  ) : (
    <SettingsList onClose={onClose} />
  )
})

/** One section, whole. Each has its own big title, so the frame has none. */
function Section({
  section,
  onClose,
}: {
  section: SettingsNavId
  onClose: () => void
}) {
  const { t } = useTranslation()
  // On a phone "desktop" is what a bigger screen adds, not a set of options.
  const invitation = section === 'desktop' && !isStandalone

  useEffect(() => {
    if (!invitation) track('settings_section_viewed', { section })
  }, [section, invitation])

  if (invitation) return <DesktopExperienceScreen onClose={onClose} />
  if (section === 'profile') return <ProfileScreen onClose={onClose} />
  return (
    <FullScreenOverlay
      onBack={onClose}
      quietTitle
      title={t(settingsSectionNameKey(section))}
    >
      <div className="px-4 pt-1">
        <SettingsSectionBody section={section} />
      </div>
    </FullScreenOverlay>
  )
}

function SettingsList({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation()
  const { pushOverlay } = useMobileActions()
  const [inside, setInside] = useState<Inside | null>(null)

  const open = useCallback(
    (next: Inside, event: MouseEvent<HTMLButtonElement>) => {
      openFrom(event.currentTarget)
      setInside(next)
    },
    [],
  )
  const openAccount = useCallback(
    (account: string, event: MouseEvent<HTMLButtonElement>) =>
      open({ account }, event),
    [open],
  )
  const back = useCallback(() => setInside(null), [])

  return (
    <>
      <FullScreenOverlay
        inert={inside !== null}
        lead={
          <Person onOpen={(event) => open({ section: 'profile' }, event)} />
        }
        onBack={onClose}
        title={t('mobile.shell.overlays.settings')}
      >
        <div className="grid grid-cols-1 gap-3.5 px-3 pt-2">
          <Accounts
            onConnect={() => pushOverlay({ kind: 'connect' })}
            onOpen={openAccount}
          />
          <Install onOpen={(event) => open({ install: true }, event)} />
          <Invitation onOpen={(event) => open({ section: 'desktop' }, event)} />
          <Sections onOpen={(section, event) => open({ section }, event)} />
        </div>
      </FullScreenOverlay>
      {inside === null ? null : 'section' in inside ? (
        <Section onClose={back} section={inside.section} />
      ) : 'install' in inside ? (
        <InstallScreen from="settings" onClose={back} />
      ) : (
        <AccountDetailScreen
          onClose={back}
          overlay={{ kind: 'accountDetail', credentialId: inside.account }}
        />
      )}
    </>
  )
}

type Open = (event: MouseEvent<HTMLButtonElement>) => void

/** Who is signed in, and the way to their profile. */
function Person({ onOpen }: { onOpen: Open }) {
  const { t } = useTranslation()
  const { session, name, email, avatarUrl } = useProfileIdentity()
  return (
    <button
      className="pl-press-row flex w-full min-w-0 items-center gap-3 rounded-2xl p-1 text-left"
      onClick={onOpen}
      type="button"
      {...PRESS}
    >
      <ProfileMark
        name={session ? name : ''}
        url={session ? avatarUrl : undefined}
      />
      <span className="min-w-0">
        <b className="block truncate font-display text-[19px] leading-[1.15] font-semibold tracking-[-0.04em]">
          {session ? name : t('settings.nav.profile')}
        </b>
        <span className="block truncate text-sm text-quiet">
          {session ? email : t('settings.profile.notSignedIn')}
        </span>
      </span>
    </button>
  )
}

/**
 * The way onto the Home Screen. It has no way to close it: it is gone when
 * Pairlens is there. An iPhone's app starts empty, so for somebody without an
 * account the time to say so is before they connect one here.
 */
function Install({ onOpen }: { onOpen: Open }) {
  const { t } = useTranslation()
  const way = useInstallWay()
  const loaded = useCredentialsStore((s) => s.loaded)
  const accounts = useCredentialsStore((s) => s.credentials.length)
  const wallets = useWalletsStore((s) => s.wallets.length)
  if (way === null) return null
  const before = loaded && accounts + wallets === 0 && startsEmpty(way)

  return (
    <button
      className="pl-press flex w-full items-center gap-3.5 rounded-[18px] bg-card py-3 pr-3.5 pl-3 text-left"
      onClick={onOpen}
      type="button"
      {...PRESS}
    >
      <AppIcon className="size-[52px]" />
      <span className="min-w-0 flex-1">
        <b className="block font-display text-[19px] leading-[1.08] font-semibold tracking-[-0.045em] text-balance">
          {t('mobile.install.offerTitle')}
        </b>
        <span className="mt-1 block text-sm leading-[1.35] text-pretty text-quiet">
          {t(before ? 'mobile.install.offerFirst' : 'mobile.install.offerBody')}
        </span>
      </span>
      <ChevronRight aria-hidden className="size-5 shrink-0 text-quiet" />
    </button>
  )
}

/** What a computer adds. Once closed it stays closed. */
function Invitation({ onOpen }: { onOpen: Open }) {
  const { t } = useTranslation()
  const [dismissed, setDismissed] = usePersistedState(
    'mobile.desktopInviteDismissed',
    false,
  )
  if (dismissed || isStandalone) return null

  // Two buttons side by side: one inside the other would eat its taps.
  return (
    <section className="relative">
      <button
        className="pl-press block w-full rounded-[18px] bg-field-iris py-3.5 pr-14 pl-4 text-left text-ink"
        onClick={onOpen}
        type="button"
        {...PRESS}
      >
        <b className="block font-display text-[19px] leading-[1.08] font-semibold tracking-[-0.045em] text-balance">
          {t('mobile.desktopInvite.bannerTitle')}
        </b>
        <span className="mt-[5px] block text-sm leading-[1.35] font-medium">
          {t('mobile.desktopInvite.bannerBody')}
        </span>
      </button>
      <button
        aria-label={t('mobile.desktopInvite.bannerDismiss')}
        className="pl-press-soft absolute top-1 right-1 flex size-11 items-center justify-center rounded-xl text-ink"
        onClick={() => setDismissed(true)}
        type="button"
        {...PRESS}
      >
        <X aria-hidden className="size-[19px] stroke-[2.25]" />
      </button>
    </section>
  )
}

function Sections({
  onOpen,
}: {
  onOpen: (section: SettingsNavId, event: MouseEvent<HTMLButtonElement>) => void
}) {
  const { t } = useTranslation()
  const values = useSectionValues()
  return (
    <section>
      <h2 className={`${BLOCK_TITLE} mx-1 mt-1.5 mb-2.5`}>
        {t('mobile.settings.terminalHeader')}
      </h2>
      <div className="grid grid-cols-2 gap-1.5">
        {VISIBLE_SETTINGS_NAV_GROUPS.flat().map(
          ({ id, icon: Icon, nameKey }) => (
            <button
              className="pl-press flex min-h-14 min-w-0 items-center gap-[11px] rounded-[15px] bg-card px-[13px] py-2 text-left last:odd:col-span-2"
              key={id}
              onClick={(event) => onOpen(id, event)}
              type="button"
              {...PRESS}
            >
              <Icon aria-hidden className="size-5 shrink-0 text-quiet" />
              <span className="min-w-0">
                <b className="block text-[15px] leading-[1.15] font-semibold wrap-anywhere">
                  {t(nameKey)}
                </b>
                {values[id] ? (
                  <span className="mt-px block truncate text-[12.5px] leading-[1.3] text-quiet">
                    {values[id]}
                  </span>
                ) : null}
              </span>
            </button>
          ),
        )}
      </div>
    </section>
  )
}

function Accounts({
  onConnect,
  onOpen,
}: {
  onConnect: () => void
  onOpen: (id: string, event: MouseEvent<HTMLButtonElement>) => void
}) {
  const { t } = useTranslation()
  const view = useValuedAccounts()
  const loadWallets = useWalletsStore((s) => s.load)
  const { sealed, loaded, status, load, reload } = useCredentialsStore()
  const [unlockOpen, setUnlockOpen] = useState(false)

  useEffect(() => {
    void load()
    void loadWallets()
  }, [load, loadWallets])

  const none = view.real.length + view.paper.length === 0

  let body: ReactNode = null
  if (sealed) {
    // A sealed vault must never look like an empty list.
    body = (
      <Waiting
        action={t('security.vault.sealedBannerAction')}
        onAction={() => setUnlockOpen(true)}
        text={t('accounts.sealedBody')}
        title={t('accounts.sealedTitle')}
      />
    )
  } else if (status === 'error') {
    body = (
      <Waiting
        action={t('common.retry')}
        onAction={() => void reload()}
        text={t('accounts.unreadableBody')}
        title={t('accounts.unreadableTitle')}
      />
    )
  } else if (!none) {
    body = <AccountTiles onOpen={onOpen} view={view} />
  } else if (loaded) {
    body = <FirstAccount onOpen={onConnect} />
  } else {
    body = <div className="h-[190px] rounded-[20px] bg-card" />
  }

  return (
    <section>
      <header className="mb-2.5 flex min-h-11 items-center justify-between gap-3 pl-1">
        <h2 className={BLOCK_TITLE}>{t('mobile.settings.accountsHeader')}</h2>
        {none && !sealed ? null : (
          <button
            className="pl-press flex h-11 shrink-0 items-center gap-1.5 rounded-xl bg-card pr-3.5 pl-2.5 text-[15px] font-semibold"
            onClick={onConnect}
            type="button"
            {...PRESS}
          >
            <Plus aria-hidden className="size-[18px] stroke-[2.25]" />
            {t('common.add')}
          </button>
        )}
      </header>
      {body}
      <StoredLocallyDisclosure className="mt-1 -mb-1.5 px-1" />
      <VaultUnlockDialog onOpenChange={setUnlockOpen} open={unlockOpen} />
    </section>
  )
}

/** The accounts are there and cannot be shown. Cream: it waits for you. */
function Waiting({
  title,
  text,
  action,
  onAction,
}: {
  title: string
  text: string
  action: string
  onAction: () => void
}) {
  return (
    <div className={`${PAPER_FILL} rounded-[20px] p-[18px] pt-5`} role="status">
      <p className="font-display text-[34px] leading-[0.95] font-bold tracking-[-0.055em] text-balance">
        {title}
      </p>
      <p className="mt-2.5 text-[15px] leading-[1.4] font-medium">{text}</p>
      <BigButton
        className="mt-[18px] bg-solid-foreground text-solid"
        onClick={onAction}
      >
        {action}
      </BigButton>
    </div>
  )
}

/** Four logos say "your exchange" faster than a sentence does. */
const WELL_KNOWN = Object.keys(CREDENTIAL_SCHEMAS).slice(0, 5)

function FirstAccount({ onOpen }: { onOpen: () => void }) {
  const { t } = useTranslation()
  return (
    <button
      className="pl-press flex min-h-[190px] w-full flex-col justify-between gap-6 rounded-[20px] bg-field-gold p-[18px] text-left text-ink"
      onClick={onOpen}
      type="button"
      {...PRESS}
    >
      <span className="flex w-full items-start justify-between pl-0.5">
        <span className="flex">
          {WELL_KNOWN.map((venue) => (
            <AccountLogo
              className="-mr-2 ring-[3px] ring-field-gold"
              key={venue}
              kind="exchange"
              size={40}
              venue={venue}
            />
          ))}
        </span>
        <ArrowRight aria-hidden className="size-6" />
      </span>
      <span>
        <b className="block font-display text-[34px] leading-[0.95] font-bold tracking-[-0.055em]">
          {t('accounts.connect')}
        </b>
        <span className="mt-2 block text-[15px] leading-[1.38] font-medium">
          {t('accounts.noExchangeAccountsDesc')}
        </span>
      </span>
    </button>
  )
}
