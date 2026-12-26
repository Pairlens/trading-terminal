// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useCallback } from 'react'
import { useNavigate } from '@tanstack/react-router'
import {
  EllipsisVertical,
  LogIn,
  LogOut,
  Monitor,
  Moon,
  Settings2,
  Sun,
  UserRound,
} from 'lucide-react'
import { useTheme } from 'next-themes'
import { useTranslation } from 'react-i18next'

import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from '@pairlens/ui/components/ui/avatar'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@pairlens/ui/components/ui/dropdown-menu'

import UserSettingsDialog from '@/components/user-settings-dialog'
import { hasAppServer } from '@/lib/auth-client'
import { useSettingsDialogStore } from '@/stores/settings-dialog-store'

/** The avatar at the foot of the rail, and the settings dialog it opens. */
export function TerminalUserMenu({
  userName,
  userEmail,
  userImage,
  authUserImage,
  customAvatarUrl,
  initials,
  isSigningOut,
  signOutError,
  onSignOut,
  hasSession,
}: {
  userName: string
  userEmail: string
  userImage?: string
  authUserImage?: string
  customAvatarUrl?: string | null
  initials: string
  isSigningOut: boolean
  signOutError: string | null
  onSignOut: () => void
  hasSession: boolean
}) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { resolvedTheme, setTheme, theme } = useTheme()
  const activeTheme =
    theme === 'system' ? 'system' : (resolvedTheme ?? 'system')
  const isSettingsOpen = useSettingsDialogStore((s) => s.isOpen)
  const setSettingsOpen = useCallback((open: boolean) => {
    const state = useSettingsDialogStore.getState()
    if (open && !state.isOpen) state.open()
    else if (!open) state.close()
  }, [])

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label={t('userMenu.accountMenu')}
          className="flex size-9 items-center justify-center rounded-full outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
        >
          {hasSession ? (
            <Avatar className="size-[30px]" size="sm">
              <AvatarImage src={userImage} alt={userName} />
              <AvatarFallback className="bg-raised text-xs font-semibold text-foreground">
                {initials}
              </AvatarFallback>
            </Avatar>
          ) : (
            <span className="flex size-[30px] items-center justify-center rounded-full bg-raised text-foreground transition-colors hover:bg-key">
              <UserRound className="size-4" />
            </span>
          )}
          <span className="sr-only">{t('userMenu.accountMenu')}</span>
          <EllipsisVertical className="sr-only size-4" />
        </DropdownMenuTrigger>

        <DropdownMenuContent
          align="end"
          className={hasSession ? 'min-w-60' : 'w-72'}
          side="right"
          sideOffset={12}
        >
          {hasSession ? (
            <DropdownMenuGroup>
              <DropdownMenuLabel className="p-0">
                <div className="flex items-center gap-2 px-1 py-1.5 text-left text-sm">
                  <Avatar className="size-9">
                    <AvatarImage src={userImage} alt={userName} />
                    <AvatarFallback className="bg-key text-[13px] font-semibold text-foreground">
                      {initials}
                    </AvatarFallback>
                  </Avatar>
                  <div className="grid flex-1 text-left leading-tight">
                    <span className="truncate font-medium">{userName}</span>
                    <span className="truncate text-xs text-muted-foreground">
                      {userEmail}
                    </span>
                  </div>
                </div>
              </DropdownMenuLabel>
            </DropdownMenuGroup>
          ) : (
            // The one loud thing in this menu, and only until there is an
            // account: a full block with one thing to press on it.
            <div className="rounded-xl bg-field-iris p-4 text-ink">
              <p className="font-display text-[23px] leading-[1.02] font-bold tracking-[-0.045em] text-balance">
                {hasAppServer ? t('userMenu.guestTitle') : t('userMenu.guest')}
              </p>
              <p className="mt-2 text-[13px] leading-[1.4] font-medium text-pretty">
                {hasAppServer
                  ? t('userMenu.guestSubtitle')
                  : t('userMenu.signInDescription')}
              </p>
              {hasAppServer && (
                <>
                  <DropdownMenuItem
                    onClick={() => void navigate({ to: '/sign-in' })}
                    className="mt-4 h-10 cursor-pointer justify-center rounded-chip bg-ink text-[13px] font-semibold text-cream focus:bg-ink focus:text-cream active:translate-y-px not-data-[variant=destructive]:focus:**:text-cream"
                  >
                    <LogIn />
                    {t('userMenu.signIn')}
                  </DropdownMenuItem>
                  <p className="mt-2.5 text-center text-xs font-medium">
                    {t('userMenu.guestReassurance')}
                  </p>
                </>
              )}
            </div>
          )}

          <DropdownMenuSeparator />

          <DropdownMenuGroup>
            <DropdownMenuItem
              onClick={() => {
                setSettingsOpen(true)
              }}
            >
              <Settings2 className="size-4" />
              {t('userMenu.settings')}
            </DropdownMenuItem>
          </DropdownMenuGroup>

          <DropdownMenuSeparator />

          <DropdownMenuGroup>
            <DropdownMenuSub>
              <DropdownMenuSubTrigger>
                <Monitor className="size-4" />
                {t('userMenu.colorMode')}
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent>
                <DropdownMenuRadioGroup
                  onValueChange={(value) => {
                    setTheme(value)
                  }}
                  value={activeTheme}
                >
                  <DropdownMenuRadioItem value="light">
                    <Sun className="size-4" />
                    {t('userMenu.light')}
                  </DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="dark">
                    <Moon className="size-4" />
                    {t('userMenu.dark')}
                  </DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="system">
                    <Monitor className="size-4" />
                    {t('userMenu.system')}
                  </DropdownMenuRadioItem>
                </DropdownMenuRadioGroup>
              </DropdownMenuSubContent>
            </DropdownMenuSub>
          </DropdownMenuGroup>

          {hasSession && (
            <>
              <DropdownMenuSeparator />

              <DropdownMenuItem
                disabled={isSigningOut}
                onClick={onSignOut}
                variant="destructive"
              >
                <LogOut className="size-4" />
                {isSigningOut
                  ? t('userMenu.signingOut')
                  : t('userMenu.signOut')}
              </DropdownMenuItem>
            </>
          )}
          {signOutError ? (
            <p className="px-2.5 pt-1 pb-2 text-xs text-down">{signOutError}</p>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
      {isSettingsOpen && (
        <UserSettingsDialog
          customAvatarUrl={customAvatarUrl}
          hasSession={hasSession}
          initials={initials}
          onOpenChange={setSettingsOpen}
          open={isSettingsOpen}
          userEmail={userEmail}
          userImage={authUserImage}
          userName={userName}
        />
      )}
    </>
  )
}
