// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useCloudSyncPreferences } from '@/hooks/use-cloud-sync'
import { useOptimisticSession } from '@/lib/session'
import { isDomainSyncEnabled } from '@/lib/sync/sync-preferences'

/** Whether what the assistant knows also goes to the user's account. */
export function useAssistantSynced(): boolean {
  const { session } = useOptimisticSession()
  // Subscribed, so whoever says it is right the moment the switch moves.
  useCloudSyncPreferences()
  return session !== null && isDomainSyncEnabled('assistant')
}
