// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useRef } from 'react'
import { useTranslation } from 'react-i18next'
import {
  ArrowRight,
  Code,
  KeyRound,
  Server,
  ShieldCheck,
  X,
} from 'lucide-react'

import { cn } from '@pairlens/ui'
import { Button } from '@pairlens/ui/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@pairlens/ui/components/ui/dialog'

import { AccountLogo } from '@/components/accounts/account-look'
import { isStandalone } from '@/lib/platform'
import { useVaultState } from '@/lib/security/vault/vault-session'
import { useCredentialsStore } from '@/stores/credentials-store'
import { useSettingsDialogStore } from '@/stores/settings-dialog-store'

const SOURCE_URL = 'https://github.com/Pairlens/trading-terminal'

// ---------------------------------------------------------------------------
// Key security explainer
//
// One dialog, opened from anywhere the app claims your keys are safe — the
// Accounts header badge and the trade ticket's connect gate today. Making the
// claim clickable everywhere it appears is the point: a promise the user
// cannot interrogate is just a slogan.
//
// It describes THIS device rather than the product in general. Which layers
// are actually in play differs by platform and by whether a vault is enrolled,
// and a dialog that described the best case regardless would be marketing
// wearing a shield icon.
//
// It also ends on the ceiling, deliberately. The same honesty the Security
// settings pane commits to (settings.security.vaultCeiling and friends): what
// the encryption does NOT defend against belongs next to what it does, or the
// user calibrates their risk against a promise the code never made.
// ---------------------------------------------------------------------------

/** Name the OS secure store for the user's platform, for a personal touch. */
function useOsVaultName(): string {
  const { t } = useTranslation()
  if (typeof navigator !== 'undefined') {
    const ua = `${navigator.platform ?? ''} ${navigator.userAgent ?? ''}`
    if (/Mac|iPhone|iPad/i.test(ua)) return t('accounts.localOnly.vaultMac')
    if (/Win/i.test(ua)) return t('accounts.localOnly.vaultWindows')
    if (/Linux|X11|CrOS/i.test(ua)) return t('accounts.localOnly.vaultLinux')
  }
  return t('accounts.localOnly.vaultGeneric')
}

export function KeySecurityDialog({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { t } = useTranslation()
  const vault = useVaultState()
  const osVault = useOsVaultName()
  const content = useRef<HTMLDivElement>(null)

  // Painted from the UI mirror on purpose — `enrolled` is a hint until the
  // record loads, and this dialog only describes state, never gates on it.
  const vaulted = vault.enrolled

  const status = isStandalone
    ? vaulted
      ? t('accounts.localOnly.statusDesktopVault', { vault: osVault })
      : t('accounts.localOnly.statusDesktop', { vault: osVault })
    : vaulted
      ? t('accounts.localOnly.statusBrowserVault')
      : t('accounts.localOnly.statusBrowserNone')

  const encryptionBody = isStandalone
    ? vaulted
      ? t('accounts.localOnly.osBodyDesktopVault', { vault: osVault })
      : t('accounts.localOnly.osBodyDesktop', { vault: osVault })
    : t('accounts.localOnly.osBodyBrowser')

  const points = [
    [t('accounts.localOnly.deviceTitle'), t('accounts.localOnly.deviceBody')],
    [t('accounts.localOnly.osTitle'), encryptionBody],
    [t('accounts.localOnly.unlockTitle'), t('accounts.localOnly.unlockBody')],
    [
      t('accounts.localOnly.openSourceTitle'),
      t('accounts.localOnly.openSourceBody'),
    ],
  ]

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/*
        Base UI focuses the first thing that can be tabbed to, a button near
        the end, and on a short screen that scrolled the title away.
      */}
      <DialogContent
        ref={content}
        initialFocus={content}
        tabIndex={-1}
        className="grid max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] gap-0 overflow-y-auto rounded-[24px] p-0 text-base outline-hidden sm:max-w-[620px] min-[1120px]:grid-cols-[minmax(0,1fr)_340px] min-[1120px]:sm:max-w-[1060px] min-[1120px]:[&>[data-slot=dialog-close]]:text-solid-foreground min-[1120px]:[&>[data-slot=dialog-close]]:hover:bg-solid-foreground/10"
      >
        <div className="min-w-0 px-6 pt-[30px] pb-7 sm:px-8">
          <DialogTitle className="max-w-[12ch] pr-10 font-display text-[clamp(36px,5vw,50px)] leading-[0.94] font-bold tracking-[-0.06em] sm:max-w-none sm:text-balance min-[1120px]:pr-0">
            {t('accounts.localOnly.title')}
          </DialogTitle>
          <DialogDescription className="mt-3 text-[15px] leading-[1.4]">
            {status}
          </DialogDescription>

          <KeyRoute className="mt-[22px] mb-5" />

          <dl className="grid gap-x-[26px] gap-y-4 sm:grid-cols-2">
            {points.map(([title, body]) => (
              <div key={title}>
                <dt className="font-display text-[17px] leading-[1.15] font-semibold tracking-[-0.035em]">
                  {title}
                </dt>
                <dd className="mt-[5px] text-[13.5px] leading-[1.42] text-pretty text-quiet">
                  {body}
                </dd>
              </div>
            ))}
          </dl>

          <div className="mt-6 flex flex-wrap items-center gap-2">
            <Button
              size="lg"
              className="h-11 px-[18px] text-[15px]"
              onClick={() => {
                onOpenChange(false)
                useSettingsDialogStore.getState().open('security')
              }}
            >
              {t('accounts.localOnly.openSecurity')}
            </Button>
            <Button
              variant="outline"
              size="lg"
              className="h-11 px-4 text-[15px]"
              nativeButton={false}
              render={
                <a href={SOURCE_URL} target="_blank" rel="noopener noreferrer">
                  <Code aria-hidden />
                  {t('accounts.localOnly.viewSource')}
                </a>
              }
            />
          </div>
        </div>

        {/*
          The limits. Cream, not red: this is what the protection is, and red
          would read as something being wrong with the setup.
        */}
        <div className="flex flex-col justify-between gap-10 bg-solid px-6 pt-[30px] pb-7 text-solid-foreground sm:px-7">
          <ShieldCheck className="size-[52px]" strokeWidth={1.75} aria-hidden />
          <div>
            <h3 className="font-display text-[40px] leading-[0.94] font-bold tracking-[-0.06em] text-balance">
              {t('accounts.localOnly.limitsTitle')}
            </h3>
            <p className="mt-4 text-[15px] leading-[1.45] font-medium text-pretty">
              {t('accounts.localOnly.limitsRunning')}
            </p>
            {vaulted && (
              <p className="mt-4 text-[15px] leading-[1.45] font-medium text-pretty">
                {t('accounts.localOnly.limitsNoRecovery')}
              </p>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}

const STOP =
  'flex min-h-[112px] flex-col justify-between gap-4 rounded-board p-3.5'
const STOP_NAME =
  'font-display text-lg leading-[1.05] font-semibold tracking-[-0.04em] text-balance'

/** Shown while nothing is connected yet: one per kind of venue. */
const EXAMPLES = ['okx', 'kraken', 'alpaca']

/** Where a key stays, where an order goes, and who gets neither. */
function KeyRoute({ className }: { className?: string }) {
  const { t } = useTranslation()
  const credentials = useCredentialsStore((s) => s.credentials)
  const connected = [...new Set(credentials.map((c) => c.market))]
  const venues = (connected.length > 0 ? connected : EXAMPLES).slice(0, 3)

  return (
    <div
      className={cn(
        'grid items-center gap-2.5 sm:grid-cols-[1fr_34px_1fr_1fr] sm:gap-0',
        className,
      )}
    >
      <div className={cn(STOP, 'bg-field-iris text-ink')}>
        <KeyRound className="size-[30px]" strokeWidth={2} aria-hidden />
        <b className={STOP_NAME}>{t('accounts.localOnly.routeDevice')}</b>
      </div>
      <ArrowRight
        className="size-[22px] justify-self-center max-sm:rotate-90"
        strokeWidth={2.25}
        aria-hidden
      />
      <div className={cn(STOP, 'bg-well')}>
        <span className="flex gap-1.5">
          {venues.map((venue) => (
            <AccountLogo key={venue} kind="exchange" venue={venue} size={30} />
          ))}
        </span>
        <b className={STOP_NAME}>{t('accounts.localOnly.routeVenues')}</b>
      </div>
      <div className={cn(STOP, 'bg-well text-quiet sm:ml-[18px]')}>
        <span className="flex items-center justify-between">
          <Server className="size-7" strokeWidth={1.75} aria-hidden />
          <X className="size-6" strokeWidth={2.5} aria-hidden />
        </span>
        <b className={STOP_NAME}>{t('accounts.localOnly.routeServers')}</b>
      </div>
    </div>
  )
}
