// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { queryOptions, useQuery } from '@tanstack/react-query'

import type { QueryClient } from '@tanstack/react-query'
import { api } from '@/lib/api'
import { captureReferral, getReferralCode } from '@/lib/referral'
import { useOptimisticSession } from '@/lib/session'

/**
 * The affiliate on somebody's account. Asking also tells the account the name
 * this device knows, which is how a link opened on a phone counts on a laptop.
 */
function accountAffiliate(userId: string | undefined) {
  return queryOptions({
    queryKey: ['account-affiliate', userId],
    queryFn: () => api.shareAffiliate(getReferralCode()),
    enabled: Boolean(userId),
    staleTime: Infinity,
    retry: false,
  })
}

/**
 * Keeps the affiliate of the address the app was opened at: on this device, and
 * on the account of whoever is signed in.
 */
export function rememberAffiliate(
  openedAt: string,
  userId: string | undefined,
  queryClient: QueryClient,
): void {
  captureReferral(openedAt)
  if (userId) void queryClient.prefetchQuery(accountAffiliate(userId))
}

/**
 * The affiliate this person came through: the one whose link was opened on this
 * device, or else the one on their account. The account's name is not stored
 * here, so it leaves with them when they sign out.
 */
export function useAffiliate(): string | null {
  const { session } = useOptimisticSession()
  const { data } = useQuery(accountAffiliate(session?.user.id))
  return getReferralCode() ?? data?.ref ?? null
}
