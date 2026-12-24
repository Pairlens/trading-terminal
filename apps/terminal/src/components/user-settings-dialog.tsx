// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
'use client'

import * as React from 'react'
import { ChevronRight, RefreshCw, Search, UserRound } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from '@pairlens/ui/components/ui/avatar'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@pairlens/ui/components/ui/dialog'
import { Input } from '@pairlens/ui/components/ui/input'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@pairlens/ui/components/ui/tooltip'

import type { SettingsSearchEntry } from '@/components/settings/settings-search-index'
import type { SettingsNavId } from '@/components/settings/settings-nav'
import { SettingsPage, SettingsTitle } from '@/components/settings/settings-kit'
// The nav map and the section bodies live beside the sections themselves, so
// the mobile settings screen can render the same ids and the same chunks.
import {
  VISIBLE_SECTION_IDS,
  VISIBLE_SETTINGS_NAV,
  VISIBLE_SETTINGS_NAV_GROUPS,
  settingsSectionNameKey,
} from '@/components/settings/settings-nav'
import { searchSettings } from '@/components/settings/settings-search-index'
import {
  SettingsSectionBody,
  SettingsSectionFallback,
} from '@/components/settings/settings-section-body'
import { track } from '@/lib/analytics-events'
import { useAppVersion } from '@/lib/app-version'
import { lazyChunk } from '@/lib/lazy-chunk'
import { isStandalone } from '@/lib/platform'
import { manualUpdateCheck } from '@/lib/update-check'
import { useSettingsDialogStore } from '@/stores/settings-dialog-store'

const LazyProfileSection = lazyChunk(() =>
  import('@/components/settings/profile-section').then((m) => ({
    default: m.ProfileSection,
  })),
)

type UserSettingsDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  userName: string
  userEmail: string
  userImage?: string
  customAvatarUrl?: string | null
  initials: string
  hasSession: boolean
}

/** What a deep link asked for (the risk pane, search, the geo dialog, …). */
const askedSection = (): SettingsNavId =>
  VISIBLE_SETTINGS_NAV.find(
    (item) => item.id === useSettingsDialogStore.getState().section,
  )?.id ?? 'profile'

export default function UserSettingsDialog({
  open,
  onOpenChange,
  userName,
  userEmail,
  userImage,
  customAvatarUrl,
  initials,
  hasSession,
}: UserSettingsDialogProps) {
  const { t } = useTranslation()
  const [section, setSection] = React.useState<SettingsNavId>(askedSection)
  const [query, setQuery] = React.useState('')
  const page = React.useRef<HTMLDivElement>(null)

  React.useEffect(() => {
    if (!open) return
    setQuery('')
    setSection(askedSection())
  }, [open])

  const searching = query.trim().length > 0

  // Landing on a section, through the list or a search result, always leaves
  // the search, or the results would keep covering what was opened.
  const openSection = React.useCallback((id: SettingsNavId) => {
    setQuery('')
    setSection(id)
    page.current?.scrollTo({ top: 0 })
  }, [])

  const results = React.useMemo(
    () =>
      searching
        ? searchSettings(query, t, VISIBLE_SECTION_IDS, (id) =>
            t(settingsSectionNameKey(id)),
          )
        : [],
    [searching, query, t],
  )

  React.useEffect(() => {
    track('settings_section_viewed', { section })
  }, [section])

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* It opens over the board, so closing it puts you back where you were.
          The size follows the window: a short laptop screen still gets a
          dialog that fits. */}
      <DialogContent className="grid h-[min(812px,calc(100dvh-2rem))] max-h-none w-[min(1240px,calc(100%-2rem))] max-w-none grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)] gap-0 overflow-hidden rounded-[24px] p-0 sm:max-w-none md:grid-cols-[236px_minmax(0,1fr)] [&>[data-slot=dialog-close]]:top-[18px] [&>[data-slot=dialog-close]]:right-[18px] [&>[data-slot=dialog-close]]:size-[38px] [&>[data-slot=dialog-close]]:rounded-[11px] [&>[data-slot=dialog-close]]:bg-card">
        <DialogTitle className="sr-only">{t('settings.title')}</DialogTitle>
        <DialogDescription className="sr-only">
          {t('settings.description')}
        </DialogDescription>

        <nav
          aria-label={t('settings.title')}
          className="hidden min-h-0 flex-col bg-card md:flex"
        >
          <div className="px-3 pt-3.5 pb-2">
            <div className="relative">
              <Search
                aria-hidden
                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                type="search"
                value={query}
                placeholder={t('settings.search.placeholder')}
                aria-label={t('settings.search.placeholder')}
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Escape' && searching) {
                    event.stopPropagation()
                    setQuery('')
                  } else if (event.key === 'Enter' && results[0]) {
                    openSection(results[0].section)
                  }
                }}
                className="h-[38px] rounded-[11px] pl-9 text-sm"
              />
            </div>
          </div>

          <div className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto px-3 pb-2 [scrollbar-width:none]">
            <NavItem
              current={!searching && section === 'profile'}
              onClick={() => openSection('profile')}
              className="mb-1 h-[54px]"
            >
              <Avatar className="size-[34px]">
                <AvatarImage
                  alt=""
                  src={customAvatarUrl ?? userImage ?? undefined}
                />
                <AvatarFallback className="group-aria-[current=page]/nav:bg-background group-aria-[current=page]/nav:text-foreground">
                  {hasSession ? (
                    initials
                  ) : (
                    <UserRound className="size-[18px]" />
                  )}
                </AvatarFallback>
              </Avatar>
              <span className="grid min-w-0 leading-[1.2]">
                <b className="truncate font-semibold text-foreground group-aria-[current=page]/nav:text-current">
                  {hasSession ? userName : t('settings.nav.profile')}
                </b>
                <span className="truncate text-[12.5px] font-normal">
                  {hasSession ? userEmail : t('settings.profile.notSignedIn')}
                </span>
              </span>
            </NavItem>
            {VISIBLE_SETTINGS_NAV_GROUPS.map((group, i) => (
              <div
                key={group[0].id}
                className={cn('flex flex-col gap-0.5', i > 0 && 'mt-[11px]')}
              >
                {group.map((item) => (
                  <NavItem
                    key={item.id}
                    current={!searching && section === item.id}
                    onClick={() => openSection(item.id)}
                  >
                    <item.icon aria-hidden className="size-[18px] shrink-0" />
                    <span className="truncate">{t(item.nameKey)}</span>
                  </NavItem>
                ))}
              </div>
            ))}
          </div>
          <AppVersionFooter />
        </nav>

        <div
          ref={page}
          className="min-w-0 overflow-y-auto px-6 pt-7 pb-[30px] [scrollbar-width:none] md:pr-[74px] md:pl-[34px]"
        >
          {searching ? (
            <SettingsSearchResults
              onNavigate={openSection}
              query={query}
              results={results}
            />
          ) : section === 'profile' ? (
            <React.Suspense fallback={<SettingsSectionFallback />}>
              <LazyProfileSection
                hasSession={hasSession}
                userName={userName}
                userEmail={userEmail}
                userImage={userImage}
                customAvatarUrl={customAvatarUrl}
              />
            </React.Suspense>
          ) : (
            <SettingsSectionBody key={section} section={section} />
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}

function NavItem({
  current,
  className,
  ...props
}: React.ComponentProps<'button'> & { current: boolean }) {
  return (
    <button
      type="button"
      aria-current={current ? 'page' : undefined}
      className={cn(
        'group/nav flex h-9 shrink-0 cursor-pointer items-center gap-[11px] rounded-[10px] px-[11px] text-left text-[14.5px] font-medium text-muted-foreground transition-colors outline-hidden hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring aria-[current=page]:bg-foreground aria-[current=page]:font-semibold aria-[current=page]:text-background',
        className,
      )}
      {...props}
    />
  )
}

/**
 * Which build is running: the answer to "what version am I on?", parked
 * where people already go looking for it. Desktop reports the installed
 * bundle's version (from Tauri), browser builds the version baked in at
 * build time; see @/lib/app-version.
 */
function AppVersionFooter() {
  const { t } = useTranslation()
  const version = useAppVersion()
  const [checking, setChecking] = React.useState(false)
  const platform = isStandalone
    ? t('settings.about.desktop')
    : t('settings.about.browser')

  // Same manual check as the omni search action; the answer (up to date, an
  // update prompt, or a failure) arrives as a message. The icon spins for as
  // long as the check is in flight.
  const onCheck = () => {
    if (checking) return
    setChecking(true)
    void manualUpdateCheck().finally(() => setChecking(false))
  }

  return (
    <div className="flex shrink-0 items-center justify-between gap-1 pt-2 pr-3 pb-3 pl-[23px]">
      <p className="truncate text-[12.5px] text-muted-foreground tabular-nums">
        Pairlens v{version}, {platform}
      </p>
      <Tooltip>
        <TooltipTrigger
          render={
            <button
              type="button"
              aria-label={t('updater.checkNow')}
              onClick={onCheck}
              className="flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-pick text-muted-foreground transition-colors outline-hidden hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
            >
              <RefreshCw
                aria-hidden
                className={cn('size-3.5', checking && 'animate-spin')}
              />
            </button>
          }
        />
        <TooltipContent>{t('updater.checkNow')}</TooltipContent>
      </Tooltip>
    </div>
  )
}

/**
 * The page while a search is on: matching settings under their section, in
 * nav order. A row goes to its section. The sections are chunks of their own,
 * so the search points at them rather than drawing them here.
 */
function SettingsSearchResults({
  onNavigate,
  query,
  results,
}: {
  onNavigate: (section: SettingsNavId) => void
  query: string
  results: Array<SettingsSearchEntry>
}) {
  const { t } = useTranslation()

  if (results.length === 0) {
    return (
      <div className="flex h-full items-center justify-center">
        <p className="text-[15px] font-semibold">
          {t('settings.search.noResults', { query: query.trim() })}
        </p>
      </div>
    )
  }

  const sections = VISIBLE_SETTINGS_NAV.filter((item) =>
    results.some((entry) => entry.section === item.id),
  )

  return (
    <SettingsPage>
      <SettingsTitle title={t('settings.search.title')} />
      {sections.map((item) => (
        <section key={item.id} className="mt-6">
          <h3 className="flex items-center gap-2.5 text-[15px] font-semibold text-muted-foreground">
            <item.icon aria-hidden className="size-[17px]" />
            {t(item.nameKey)}
          </h3>
          <ul className="mt-2 grid gap-1.5">
            {results
              .filter((entry) => entry.section === item.id)
              .map((entry) => (
                <li key={entry.titleKey}>
                  <button
                    type="button"
                    onClick={() => onNavigate(entry.section)}
                    className="group flex w-full cursor-pointer items-center gap-4 rounded-[13px] bg-card px-4 py-3 text-left transition-colors outline-hidden hover:bg-key focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block text-[15px] leading-[1.3] font-semibold">
                        {t(entry.titleKey)}
                      </span>
                      {entry.descriptionKey ? (
                        <span className="mt-0.5 line-clamp-2 block text-[13.5px] leading-[1.36] text-muted-foreground">
                          {t(entry.descriptionKey)}
                        </span>
                      ) : null}
                    </span>
                    <ChevronRight
                      aria-hidden
                      className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5"
                    />
                  </button>
                </li>
              ))}
          </ul>
        </section>
      ))}
    </SettingsPage>
  )
}
