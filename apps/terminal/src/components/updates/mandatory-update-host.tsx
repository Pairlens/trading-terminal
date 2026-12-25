// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useEffect } from 'react'

import { useOptimisticSession } from '@/lib/session'
import { checkUpdatePolicy } from '@/lib/update-policy'
import { askForMandatoryUpdate } from '@/lib/update-prompt'
import { useUpdateRequired } from '@/stores/update-store'

const CHECK_INTERVAL_MS = 60 * 60 * 1000

/**
 * Tells somebody signed in that their account no longer takes this version.
 * Signed out there is nothing to lose, so nothing is said here: the sign-in
 * page says it when they get there. Mounted once, above both shells.
 */
export function MandatoryUpdateHost() {
  const required = useUpdateRequired()
  const signedIn = Boolean(useOptimisticSession().session)

  useEffect(() => {
    void checkUpdatePolicy()
    const timer = setInterval(() => void checkUpdatePolicy(), CHECK_INTERVAL_MS)
    return () => clearInterval(timer)
  }, [])

  useEffect(() => {
    if (required && signedIn) return askForMandatoryUpdate()
  }, [required, signedIn])

  return null
}
