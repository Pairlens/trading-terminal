// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Changing your name and your picture, for the settings on a computer and on
 * the phone. One place, so both refuse the same names and the same files.
 */
import { useEffect, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'

import { api, queryKeys } from '@/lib/api'
import { authClient } from '@/lib/auth-client'
import { ALLOWED_IMAGE_TYPES, MAX_IMAGE_SIZE_BYTES } from '@/lib/avatar'
import { posesAsPairlens } from '@/lib/workspace-store/public-name'

export type ProfileEditor = {
  name: string
  setName: (name: string) => void
  /** The picture the user uploaded, if any: the one that can be removed. */
  avatarUrl: string | null
  /** The name reads as ours, which only Pairlens may do. */
  poses: boolean
  canSave: boolean
  busy: boolean
  saving: boolean
  uploading: boolean
  /** How the last thing went, until something else is tried. */
  said: { bad: boolean; text: string } | null
  saveName: () => void
  upload: (file: File) => void
  removeAvatar: () => void
}

export function useProfileEditor({
  userName,
  customAvatarUrl,
  onNameSaved,
}: {
  userName: string
  customAvatarUrl?: string | null
  onNameSaved?: () => void
}): ProfileEditor {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [name, setName] = useState(userName)
  const [avatarUrl, setAvatarUrl] = useState(customAvatarUrl ?? null)
  const [said, setSaid] = useState<ProfileEditor['said']>(null)
  // Another device may have changed them.
  useEffect(() => setName(userName), [userName])
  useEffect(() => setAvatarUrl(customAvatarUrl ?? null), [customAvatarUrl])

  const typed = name.trim()
  const poses = posesAsPairlens(typed)

  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.currentUser() }),
      queryClient.invalidateQueries({ queryKey: queryKeys.userSettings() }),
    ])
  const failed = (error: Error) => setSaid({ bad: true, text: error.message })

  const save = useMutation({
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
      onNameSaved?.()
    },
    onError: failed,
  })

  const uploadAvatar = useMutation({
    mutationFn: async (picked: File) => {
      // Refused here and not at the server: a photo off a camera is easily
      // tens of megabytes, on a connection that may charge for them.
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

  const remove = useMutation({
    mutationFn: () => api.removeAvatar(),
    onMutate: () => setSaid(null),
    onSuccess: async () => {
      setAvatarUrl(null)
      await refresh()
      setSaid({ bad: false, text: t('settings.profile.imageRemoved') })
    },
    onError: failed,
  })

  const busy = save.isPending || uploadAvatar.isPending || remove.isPending
  const canSave = !busy && !poses && typed !== userName.trim()

  return {
    name,
    setName: (next) => {
      setName(next)
      setSaid(null)
    },
    avatarUrl,
    poses,
    canSave,
    busy,
    saving: save.isPending,
    uploading: uploadAvatar.isPending,
    said,
    saveName: () => {
      if (canSave) save.mutate()
    },
    upload: (file) => uploadAvatar.mutate(file),
    removeAvatar: () => remove.mutate(),
  }
}
