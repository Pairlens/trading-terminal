// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Your profile on the phone: the name and the picture other people see, and
 * the way out of the account.
 *
 * Changing them goes through the hook the desktop's settings use
 * (`useProfileEditor`), so both refuse the same names and the same files, and
 * a name changed on the phone is the name the laptop shows on its next focus.
 *
 * Signed in or not is a whole different screen, and swapping between them is
 * exactly what has to happen the moment a sign-out lands while this one is up.
 */
import { memo, useRef, useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import {
  Camera,
  CircleUser,
  Cloud,
  Loader2,
  LogOut,
  RefreshCw,
  RotateCcw,
  Trash2,
  UserRound,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
import { AskSheet } from '../primitives/ask-sheet'
import { FactRow, FactRows } from '../primitives/fact-rows'
import { FullScreenOverlay } from '../primitives/full-screen-overlay'
import { NameField } from '../primitives/name-field'
import { BigButton } from '../primitives/phone-kit'
import { PRESS } from '../primitives/press'
import type { ChangeEvent } from 'react'
import { useProfileEditor } from '@/hooks/use-profile-editor'
import { useResetTutorial } from '@/hooks/use-reset-tutorial'
import { track } from '@/lib/analytics-events'
import { api, clearSessionCache, queryKeys, resolveUrl } from '@/lib/api'
import { useAppVersion } from '@/lib/app-version'
import { authClient, hasAppServer } from '@/lib/auth-client'
import { AVATAR_ACCEPT } from '@/lib/avatar'
import { fitTitle } from '@/lib/fit-title'
import { haptic } from '@/lib/haptics'
import { toast } from '@/lib/messages'
import { isStandalone } from '@/lib/platform'
import { useOptimisticSession } from '@/lib/session'
import { manualUpdateCheck } from '@/lib/update-check'
import { PUBLIC_NAME_LENGTH } from '@/lib/workspace-store/public-name'

/**
 * Who is signed in, for the top of Settings and for this screen.
 *
 * Same order the desktop uses: the App Server's record wins over the session's
 * copy (it is the one that changes when the name is edited), and an uploaded
 * picture wins over what the sign-in brought. Both queries are the ones
 * `_terminal` already holds, so this reads a warm cache.
 */
export function useProfileIdentity() {
  const { session } = useOptimisticSession()
  const { data: currentUser } = useQuery({
    queryKey: queryKeys.currentUser(),
    queryFn: () => api.getCurrentUser(),
    enabled: Boolean(session),
  })
  const { data: userSettings } = useQuery({
    queryKey: queryKeys.userSettings(),
    queryFn: () => api.getUserSettings(),
    enabled: Boolean(session),
  })

  const email = currentUser?.email ?? session?.user.email ?? ''
  const customAvatarUrl = resolveUrl(userSettings?.avatarUrl) ?? null
  return {
    session,
    email,
    name: currentUser?.name ?? session?.user.name ?? email.split('@')[0] ?? '',
    /** Only the picture the user uploaded, which is the one to remove. */
    customAvatarUrl,
    /** The one that came with the sign-in. */
    image: currentUser?.image ?? session?.user.image ?? undefined,
    avatarUrl:
      customAvatarUrl ?? currentUser?.image ?? session?.user.image ?? undefined,
  }
}

const initialOf = (name: string): string => [...name.trim()][0] ?? ''

/** Your picture, or the first letter of your name, on iris. */
export function ProfileMark({
  name,
  url,
}: {
  /** Empty for nobody. */
  name: string
  url: string | undefined
}) {
  // By address, so a new picture gets its own try.
  const [broken, setBroken] = useState<string | null>(null)
  if (url && url !== broken) {
    return (
      <img
        alt=""
        className="size-[46px] shrink-0 rounded-[15px] object-cover"
        onError={() => setBroken(url)}
        src={url}
      />
    )
  }
  return (
    <span className="flex size-[46px] shrink-0 items-center justify-center rounded-[15px] bg-field-iris font-display text-[25px] leading-none font-bold text-ink uppercase">
      {initialOf(name) || <UserRound aria-hidden className="size-6" />}
    </span>
  )
}

export const ProfileScreen = memo(function ProfileScreen({
  onClose,
}: {
  onClose: () => void
}) {
  const { t } = useTranslation()
  const { session } = useOptimisticSession()
  return (
    <FullScreenOverlay onBack={onClose} title={t('settings.nav.profile')}>
      <div className="flex min-h-full flex-col px-4">
        {session ? <SignedIn /> : <SignedOut />}
        <Version />
      </div>
    </FullScreenOverlay>
  )
})

const NAME = { size: 50, height: 138, leading: 0.94 }

function SignedIn() {
  const { t } = useTranslation()
  const { email, name: userName, image, customAvatarUrl } = useProfileIdentity()
  const fileRef = useRef<HTMLInputElement>(null)
  const editor = useProfileEditor({ userName, customAvatarUrl })
  const { name, avatarUrl, poses, busy, said, uploading } = editor
  const [asking, setAsking] = useState(false)

  const picture = avatarUrl ?? image
  const shown = name.trim() || t('settings.profile.namePlaceholder')

  const signOut = useMutation({
    mutationFn: async () => {
      clearSessionCache()
      const result = await authClient.signOut()
      if (result.error) {
        throw new Error(result.error.message ?? t('common.unknownError'))
      }
    },
    onSuccess: () => {
      track('signed_out')
      toast.success(t('userMenu.signedOut'))
    },
    onError: (error: Error) =>
      toast.error(t('userMenu.signOut'), { description: error.message }),
  })

  const onPick = (event: ChangeEvent<HTMLInputElement>) => {
    const picked = event.target.files?.[0]
    // Empty again first: the same file twice in a row fires no change, and
    // "nothing happened" looks just like an upload that failed.
    event.target.value = ''
    if (picked) editor.upload(picked)
  }

  return (
    <>
      <section className="relative flex h-[290px] shrink-0 items-end gap-3 overflow-hidden rounded-[28px] bg-field-iris px-5 pb-4 text-ink">
        <span
          aria-hidden
          className="pointer-events-none absolute -top-[54px] -right-3 font-display text-[400px] leading-none font-bold tracking-[-0.08em] uppercase opacity-15 select-none"
        >
          {initialOf(shown)}
        </span>
        {picture ? (
          <img
            alt=""
            className="absolute top-5 left-5 size-[92px] rounded-[26px] object-cover"
            src={picture}
          />
        ) : null}
        <h3
          className="relative min-w-0 flex-1 pb-1 font-display leading-[0.94] font-bold tracking-[-0.065em] wrap-anywhere"
          style={{ fontSize: fitTitle(shown, { ...NAME, width: 190 }) }}
        >
          {shown}
        </h3>
        <input
          accept={AVATAR_ACCEPT}
          className="hidden"
          onChange={onPick}
          ref={fileRef}
          type="file"
        />
        <div className="relative flex shrink-0 gap-1.5">
          {avatarUrl ? (
            <button
              aria-label={t('mobile.profile.removePhoto')}
              className="pl-press flex size-12 items-center justify-center rounded-2xl bg-ink/12 disabled:opacity-50"
              disabled={busy}
              onClick={editor.removeAvatar}
              type="button"
              {...PRESS}
            >
              <Trash2 aria-hidden className="size-[19px]" />
            </button>
          ) : null}
          <button
            aria-label={t('mobile.profile.choosePhoto')}
            className="pl-press flex h-12 items-center gap-2 rounded-2xl bg-ink px-[15px] text-base font-semibold text-cream disabled:opacity-60"
            disabled={busy}
            onClick={() => fileRef.current?.click()}
            type="button"
            {...PRESS}
          >
            {uploading ? (
              <Loader2 aria-hidden className="size-[19px] animate-spin" />
            ) : (
              <Camera aria-hidden className="size-[19px]" />
            )}
            {avatarUrl
              ? null
              : t(
                  uploading
                    ? 'mobile.profile.photoSending'
                    : 'mobile.profile.photo',
                )}
          </button>
        </div>
      </section>

      <NameField
        aria-invalid={poses}
        autoCapitalize="words"
        canSave={editor.canSave}
        className="mt-5"
        disabled={busy}
        label={t('settings.profile.displayName')}
        maxLength={PUBLIC_NAME_LENGTH}
        onChange={editor.setName}
        onSave={editor.saveName}
        placeholder={t('settings.profile.namePlaceholder')}
        saving={editor.saving}
        value={name}
      />
      <p
        className={cn(
          'mt-2.5 text-sm leading-[1.4]',
          poses || said?.bad
            ? 'font-semibold text-destructive'
            : said
              ? 'font-semibold'
              : 'text-quiet',
        )}
        role="status"
      >
        {poses
          ? t('workspaceStore.share.onlyPairlens')
          : (said?.text ?? t('settings.profile.nameHint'))}
      </p>

      <div className="mt-2.5 mb-6">
        <FactRows>
          <FactRow name={t('settings.profile.email')}>{email}</FactRow>
          <Tutorial />
        </FactRows>
      </div>
      <BigButton
        className="mt-auto shrink-0 bg-card"
        disabled={signOut.isPending}
        onClick={() => setAsking(true)}
      >
        <LogOut aria-hidden className="size-[19px]" />
        {t('userMenu.signOut')}
      </BigButton>
      <AskSheet
        body={t('mobile.settings.signOutBody')}
        no={t('common.cancel')}
        onOpenChange={setAsking}
        onYes={() => {
          haptic('impact')
          setAsking(false)
          signOut.mutate()
        }}
        open={asking}
        title={t('mobile.settings.signOutTitle')}
        yes={t('userMenu.signOut')}
      />
    </>
  )
}

/** Signed out, the screen says what an account adds, and nothing else. */
function SignedOut() {
  const { t } = useTranslation()
  const benefits = [
    { icon: RefreshCw, text: t('settings.profile.signInBenefitSync') },
    { icon: CircleUser, text: t('settings.profile.signInBenefitProfile') },
    { icon: Cloud, text: t('settings.profile.signInBenefitBackup') },
  ]
  return (
    <>
      <section className="rounded-[28px] bg-field-iris px-5 pt-6 pb-5 text-ink">
        <h3 className="font-display text-[42px] leading-[0.92] font-bold tracking-[-0.065em] text-balance">
          {t('settings.profile.signInTitle')}
        </h3>
        <p className="mt-3 text-[15.5px] leading-[1.4] font-medium">
          {t('settings.profile.signInDescription')}
        </p>
        <ul className="mt-7 grid gap-3.5">
          {benefits.map(({ icon: Icon, text }) => (
            <li
              className="flex items-center gap-3 font-display text-lg leading-[1.15] font-semibold tracking-[-0.035em]"
              key={text}
            >
              <Icon aria-hidden className="size-[22px] shrink-0" />
              {text}
            </li>
          ))}
        </ul>
        {/* A build with no App Server has no account to sign in to. */}
        {hasAppServer ? (
          <a
            className="pl-press mt-7 flex h-14 items-center justify-center rounded-2xl bg-ink font-display text-lg font-semibold tracking-[-0.02em] text-cream"
            href="/sign-in"
            {...PRESS}
          >
            {t('settings.profile.signInButton')}
          </a>
        ) : null}
      </section>
      <div className="mt-3 mb-6">
        <FactRows>
          <Tutorial />
        </FactRows>
      </div>
      <span className="mt-auto" />
    </>
  )
}

/** Belongs to the install and not to the account, so it is always offered. */
function Tutorial() {
  const { t } = useTranslation()
  const replay = useResetTutorial()
  return (
    <FactRow name={t('mobile.profile.tutorial')}>
      <button
        className="pl-press-text -mr-2 flex h-12 items-center gap-1.5 px-2 font-semibold"
        onClick={replay}
        type="button"
        {...PRESS}
      >
        {t('mobile.profile.replay')}
        <RotateCcw aria-hidden className="size-[17px]" />
      </button>
    </FactRow>
  )
}

/** Which build this is. A tap asks whether there is a newer one. */
function Version() {
  const { t } = useTranslation()
  const version = useAppVersion()
  const [checking, setChecking] = useState(false)

  const check = () => {
    if (checking) return
    haptic('selection')
    setChecking(true)
    void manualUpdateCheck().finally(() => setChecking(false))
  }

  return (
    <button
      className="pl-press-text -mb-4 flex min-h-12 shrink-0 items-center gap-2 text-sm text-quiet"
      onClick={check}
      type="button"
      {...PRESS}
    >
      {t(
        isStandalone ? 'mobile.profile.onDesktop' : 'mobile.profile.inBrowser',
        {
          version,
        },
      )}
      <span className="sr-only">{t('updater.checkNow')}</span>
      <RefreshCw
        aria-hidden
        className={cn('size-3.5', checking && 'animate-spin')}
      />
    </button>
  )
}
