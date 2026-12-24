// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useEffect, useId, useRef, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import {
  ArrowRight,
  Camera,
  CircleUser,
  Cloud,
  RefreshCw,
  RotateCcw,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
import { Button } from '@pairlens/ui/components/ui/button'
import { Input } from '@pairlens/ui/components/ui/input'

import {
  SettingsButton,
  SettingsPage,
  SettingsRow,
  SettingsRows,
  SettingsTitle,
} from './settings-kit'
import type { WorkspaceTemplate } from '@/lib/workspace-store/types'
import type { ChangeEvent, FormEvent } from 'react'
import { sectionFill } from '@/components/chrome/rail-chrome'
import { DeskDrawing } from '@/components/workspace-store/desk-drawing'
import { DeskMaker } from '@/components/workspace-store/desk-maker'
import { useResetTutorial } from '@/hooks/use-reset-tutorial'
import { api, queryKeys } from '@/lib/api'
import { authClient, hasAppServer } from '@/lib/auth-client'
import {
  ALLOWED_IMAGE_TYPES,
  AVATAR_ACCEPT,
  MAX_IMAGE_SIZE_BYTES,
} from '@/lib/avatar'
import { prefersReducedMotion } from '@/lib/motion/reduced-motion'
import {
  PUBLIC_NAME_LENGTH,
  posesAsPairlens,
} from '@/lib/workspace-store/public-name'
import { useWorkspaceTemplates } from '@/lib/workspace-store/use-workspace-templates'
import { useSettingsDialogStore } from '@/stores/settings-dialog-store'

export type ProfileSectionProps = {
  hasSession: boolean
  userName: string
  userEmail: string
  userImage?: string
  customAvatarUrl?: string | null
}

export function ProfileSection({
  hasSession,
  ...account
}: ProfileSectionProps) {
  return (
    <SettingsPage>
      {hasSession ? <Account {...account} /> : <SignInPrompt />}
    </SettingsPage>
  )
}

function Account({
  userName,
  userEmail,
  userImage,
  customAvatarUrl,
}: Omit<ProfileSectionProps, 'hasSession'>) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const id = useId()
  const file = useRef<HTMLInputElement>(null)
  const desksRef = useRef<HTMLUListElement>(null)

  const [name, setName] = useState(userName)
  const [avatarUrl, setAvatarUrl] = useState(customAvatarUrl ?? null)
  const [said, setSaid] = useState<{ bad: boolean; text: string } | null>(null)
  useEffect(() => setName(userName), [userName])
  useEffect(() => setAvatarUrl(customAvatarUrl ?? null), [customAvatarUrl])

  const { templates } = useWorkspaceTemplates()
  const desks = templates.filter((template) => template.community?.mine)

  const typed = name.trim()
  const poses = posesAsPairlens(typed)
  const dirty = typed !== userName.trim()

  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.currentUser() }),
      queryClient.invalidateQueries({ queryKey: queryKeys.userSettings() }),
    ])
  const failed = (error: Error) => setSaid({ bad: true, text: error.message })

  const saveName = useMutation({
    mutationFn: async () => {
      if (!typed) throw new Error(t('settings.profile.nameRequired'))
      const result = await authClient.updateUser({ name: typed })
      if (result.error) {
        throw new Error(
          result.error.message ?? t('settings.profile.nameUpdateFailed'),
        )
      }
    },
    onMutate: () => setSaid(null),
    onSuccess: async () => {
      // The desks carry the name too, so they are asked for again.
      await Promise.all([
        refresh(),
        queryClient.invalidateQueries({ queryKey: queryKeys.workspaceStore() }),
      ])
      setSaid({ bad: false, text: t('settings.profile.savedSuccess') })
      hop(desksRef.current)
    },
    onError: failed,
  })

  const uploadAvatar = useMutation({
    mutationFn: async (picked: File) => {
      if (!ALLOWED_IMAGE_TYPES.has(picked.type)) {
        throw new Error(t('settings.profile.invalidImageType'))
      }
      if (picked.size > MAX_IMAGE_SIZE_BYTES) {
        throw new Error(t('settings.profile.imageTooLarge'))
      }
      return api.uploadAvatar(picked)
    },
    onMutate: () => setSaid(null),
    onSuccess: async (result) => {
      setAvatarUrl(result.avatarUrl)
      await refresh()
      setSaid({ bad: false, text: t('settings.profile.imageUpdated') })
    },
    onError: failed,
  })

  const removeAvatar = useMutation({
    mutationFn: () => api.removeAvatar(),
    onMutate: () => setSaid(null),
    onSuccess: async () => {
      setAvatarUrl(null)
      await refresh()
      setSaid({ bad: false, text: t('settings.profile.imageRemoved') })
    },
    onError: failed,
  })

  const busy =
    saveName.isPending || uploadAvatar.isPending || removeAvatar.isPending
  const picture = avatarUrl ?? userImage
  const shownName = typed || t('settings.profile.namePlaceholder')

  const onPick = (event: ChangeEvent<HTMLInputElement>) => {
    const picked = event.target.files?.[0]
    if (picked) uploadAvatar.mutate(picked)
    event.target.value = ''
  }

  const onSave = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!poses && dirty) saveName.mutate()
  }

  return (
    <>
      <SettingsTitle title={t('settings.nav.profile')} />
      <div
        className={cn(
          'mt-[22px] grid gap-2.5',
          desks.length > 0 && '@[640px]/set:grid-cols-2',
        )}
      >
        <section className="relative flex h-[318px] flex-col justify-end overflow-hidden rounded-[18px] bg-field-iris px-[22px] pb-5 text-ink">
          <span
            aria-hidden
            className="pointer-events-none absolute -top-[52px] -right-3.5 font-display text-[420px] leading-none font-bold tracking-[-0.08em] uppercase opacity-15 select-none"
          >
            {[...shownName][0]}
          </span>
          {picture ? (
            <img
              src={picture}
              alt=""
              className="absolute top-5 left-[22px] size-[84px] rounded-[22px] object-cover"
            />
          ) : null}
          <h3
            className={cn(
              'relative line-clamp-3 py-1 font-display leading-[0.9] font-bold tracking-[-0.065em] wrap-anywhere',
              shownName.length > 14 || desks.length > 0
                ? 'text-[42px]'
                : 'text-[60px]',
            )}
          >
            {shownName}
          </h3>
          <div className="relative mt-3.5 flex flex-wrap gap-2">
            <input
              ref={file}
              type="file"
              accept={AVATAR_ACCEPT}
              onChange={onPick}
              className="hidden"
            />
            <button
              type="button"
              disabled={busy}
              onClick={() => file.current?.click()}
              title={t('settings.profile.imageHint')}
              className="flex h-[42px] cursor-pointer items-center gap-2 rounded-xl bg-ink px-3.5 text-[14.5px] font-semibold text-cream outline-hidden transition-transform focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2 focus-visible:ring-offset-field-iris active:translate-y-0.5 disabled:opacity-60"
            >
              <Camera aria-hidden className="size-[18px]" />
              {uploadAvatar.isPending
                ? t('settings.profile.uploading')
                : t('settings.profile.uploadImage')}
            </button>
            {avatarUrl ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => removeAvatar.mutate()}
                className="flex h-[42px] cursor-pointer items-center rounded-xl px-3.5 text-[14.5px] font-semibold outline-hidden hover:underline hover:underline-offset-4 focus-visible:ring-2 focus-visible:ring-ink disabled:opacity-60"
              >
                {t('settings.profile.remove')}
              </button>
            ) : null}
          </div>
        </section>
        {desks.length > 0 ? (
          <SharedDesks desks={desks} listRef={desksRef} />
        ) : null}
      </div>

      <label
        htmlFor={`${id}-name`}
        className="mt-6 block text-[15px] font-semibold"
      >
        {t('settings.profile.displayName')}
      </label>
      <form
        onSubmit={onSave}
        className="mt-1.5 grid grid-cols-[minmax(0,1fr)_auto] gap-2"
      >
        <Input
          id={`${id}-name`}
          aria-describedby={`${id}-hint`}
          aria-invalid={poses}
          value={name}
          maxLength={PUBLIC_NAME_LENGTH}
          autoComplete="off"
          disabled={busy}
          placeholder={t('settings.profile.namePlaceholder')}
          onChange={(event) => {
            setName(event.target.value)
            setSaid(null)
          }}
          className="h-[52px] rounded-xl px-3.5 font-display text-xl font-semibold tracking-[-0.035em] md:text-xl"
        />
        <Button
          type="submit"
          variant={dirty && !poses ? 'default' : 'secondary'}
          disabled={busy || !dirty || poses}
          className="h-[52px] rounded-xl px-5 text-[15px] font-semibold @[560px]/set:min-w-[150px]"
        >
          {saveName.isPending
            ? t('settings.profile.saving')
            : t('settings.profile.saveChanges')}
        </Button>
      </form>
      <p
        id={`${id}-hint`}
        role="status"
        className={cn(
          'mt-2 text-sm leading-[1.4]',
          poses || said?.bad
            ? 'font-semibold text-destructive'
            : said
              ? 'font-semibold'
              : 'text-muted-foreground',
        )}
      >
        {poses
          ? t('workspaceStore.share.onlyPairlens')
          : (said?.text ?? t('settings.profile.nameHint'))}
      </p>

      <SettingsRows>
        <SettingsRow title={t('settings.profile.email')}>
          <span className="max-w-[320px] truncate text-[15px] font-medium">
            {userEmail}
          </span>
        </SettingsRow>
        <ResetTutorialRow />
      </SettingsRows>
    </>
  )
}

/** The desks people know you by. */
function SharedDesks({
  desks,
  listRef,
}: {
  desks: Array<WorkspaceTemplate>
  listRef: React.RefObject<HTMLUListElement | null>
}) {
  const { t } = useTranslation()
  return (
    <section
      className={cn(
        'flex h-[318px] min-w-0 flex-col rounded-[18px] px-5 pt-5 pb-[18px]',
        sectionFill('workspace-store'),
      )}
    >
      <h3 className="font-display text-[21px] leading-[1.1] font-semibold tracking-[-0.04em]">
        {t('settings.profile.desksYouShare', { count: desks.length })}
      </h3>
      <ul
        ref={listRef}
        className="mt-auto grid max-h-[230px] gap-2 overflow-y-auto [scrollbar-width:none]"
      >
        {desks.map((desk) => (
          <li
            key={desk.id}
            className="grid h-[70px] grid-cols-[88px_minmax(0,1fr)] items-center gap-[13px] rounded-[13px] bg-card p-[7px] text-foreground"
          >
            <DeskDrawing
              layout={desk.layout}
              seed={desk.id}
              className="h-14 w-[88px] rounded-lg bg-background"
            />
            <span className="min-w-0">
              <b className="block truncate font-display text-[17px] leading-[1.1] font-semibold tracking-[-0.035em]">
                {desk.name}
              </b>
              <DeskMaker template={desk} className="mt-[3px]" />
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** The new name lands on every desk, one after the other. */
function hop(list: HTMLElement | null) {
  if (!list || prefersReducedMotion()) return
  Array.from(list.children).forEach((desk, i) => {
    desk.animate(
      [
        { translate: '0' },
        { translate: '0 -9px' },
        { translate: '0 2px' },
        { translate: '0' },
      ],
      { duration: 380, delay: i * 90, easing: 'ease-out' },
    )
  })
}

function SignInPrompt() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const benefits = [
    { icon: RefreshCw, text: t('settings.profile.signInBenefitSync') },
    { icon: CircleUser, text: t('settings.profile.signInBenefitProfile') },
    { icon: Cloud, text: t('settings.profile.signInBenefitBackup') },
  ]

  return (
    <>
      <SettingsTitle
        title={t('settings.profile.signInTitle')}
        description={t('settings.profile.signInDescription')}
      />
      <section className="mt-6 flex flex-col gap-[30px] rounded-2xl bg-field-iris px-[26px] pt-[26px] pb-6 text-ink">
        <ul className="grid gap-[17px]">
          {benefits.map(({ icon: Icon, text }) => (
            <li
              key={text}
              className="flex items-center gap-[13px] font-display text-[19px] leading-[1.2] font-semibold tracking-[-0.035em]"
            >
              <Icon aria-hidden className="size-[23px] shrink-0" />
              {text}
            </li>
          ))}
        </ul>
        {hasAppServer ? (
          <button
            type="button"
            onClick={() => {
              useSettingsDialogStore.getState().close()
              void navigate({ to: '/sign-in' })
            }}
            className="flex h-[46px] cursor-pointer items-center gap-2 self-start rounded-xl bg-ink px-[18px] text-[15px] font-semibold text-cream outline-hidden transition-transform focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2 focus-visible:ring-offset-field-iris active:translate-y-0.5"
          >
            {t('settings.profile.signInButton')}
            <ArrowRight aria-hidden className="size-[17px]" />
          </button>
        ) : null}
      </section>
      <SettingsRows className="mt-6">
        <ResetTutorialRow />
      </SettingsRows>
    </>
  )
}

function ResetTutorialRow() {
  const { t } = useTranslation()
  // The keys to clear and the navigation live in the hook, shared with the
  // phone's profile screen.
  const reset = useResetTutorial()
  return (
    <SettingsRow
      title={t('settings.profile.resetTutorialTitle')}
      description={t('settings.profile.resetTutorialDescription')}
    >
      <SettingsButton onClick={reset}>
        <RotateCcw className="size-4" />
        {t('settings.profile.resetTutorialButton')}
      </SettingsButton>
    </SettingsRow>
  )
}
