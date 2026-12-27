// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useMutation, useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'

import { TerminalUserMenu } from './terminal-user-menu'
import { track } from '@/lib/analytics-events'
import { api, clearSessionCache, queryKeys, resolveUrl } from '@/lib/api'
import { authClient } from '@/lib/auth-client'
import { toast } from '@/lib/messages'
import { useOptimisticSession } from '@/lib/session'

/** The account at the foot of the rail: who is signed in, and signing out. */
export function RailAccount() {
  const { t } = useTranslation()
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

  const signOut = useMutation({
    mutationFn: async () => {
      clearSessionCache()
      const result = await authClient.signOut()
      if (result.error) {
        throw new Error(result.error.message ?? 'Failed to sign out')
      }
    },
    onSuccess: () => {
      track('signed_out')
      toast.success(t('userMenu.signedOut'))
    },
  })

  const userEmail = currentUser?.email ?? session?.user.email ?? 'local'
  const userName =
    currentUser?.name ?? session?.user.name ?? userEmail.split('@')[0]
  const authUserImage = currentUser?.image ?? session?.user.image ?? undefined
  const customAvatarUrl = resolveUrl(userSettings?.avatarUrl) ?? null
  const initials = userName
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((segment) => segment[0]?.toUpperCase() ?? '')
    .join('')

  return (
    <TerminalUserMenu
      initials={initials || 'PL'}
      isSigningOut={signOut.isPending}
      signOutError={signOut.isError ? signOut.error.message : null}
      onSignOut={() => signOut.mutate()}
      authUserImage={authUserImage}
      customAvatarUrl={customAvatarUrl}
      userEmail={userEmail}
      userImage={customAvatarUrl ?? authUserImage}
      userName={userName}
      hasSession={Boolean(session)}
    />
  )
}
