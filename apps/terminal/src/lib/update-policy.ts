// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Asks the App Server which versions may still use an account.
 *
 * A refused request says so too (`app-server-fetch.ts`), so this is for the two
 * cases with no request to refuse: somebody about to sign in, and a minimum
 * that was lowered again.
 */
import {
  CLIENT_POLICY_PATH,
  isPlainVersion,
  isVersionBelow,
} from '@pairlens/shared/client-version'
import type { ClientPolicyResponse } from '@pairlens/shared/client-version'

import { appServerUrl } from '@/lib/api'
import { CLIENT_SURFACE } from '@/lib/app-server-fetch'
import { BUILD_VERSION } from '@/lib/app-version'
import { hasAppServer } from '@/lib/auth-client'
import { setRequiredVersion } from '@/stores/update-store'

/** No answer changes nothing: an App Server that is down refuses nobody. */
export async function checkUpdatePolicy(): Promise<void> {
  if (!hasAppServer || CLIENT_SURFACE === 'dev') return
  try {
    const response = await fetch(`${appServerUrl}${CLIENT_POLICY_PATH}`)
    if (!response.ok) return
    const { minVersion } =
      (await response.json()) as Partial<ClientPolicyResponse>
    if (minVersion !== null && !isPlainVersion(String(minVersion))) return
    setRequiredVersion(
      minVersion && isVersionBelow(BUILD_VERSION, minVersion)
        ? minVersion
        : null,
    )
  } catch {
    // Offline.
  }
}
