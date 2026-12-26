// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { createFileRoute, useNavigate, useRouter } from '@tanstack/react-router'

import type { SignInPhase } from '@/components/sign-in-experience'
import { SignInExperience } from '@/components/sign-in-experience'
import { useOptimisticSession } from '@/lib/session'
import { useSignInFlow } from '@/hooks/use-sign-in-flow'
import { walkIn } from '@/lib/motion/walk-in'

export const Route = createFileRoute('/sign-in')({ component: SignInPage })

function SignInPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const router = useRouter()
  const { session, isCheckingSession } = useOptimisticSession()

  // A fresh sign-in holds the page for "You're in." before entering. The
  // promise is the terminal's own code, on its way.
  const [loading, setLoading] = useState<Promise<unknown> | null>(null)
  const flow = useSignInFlow({
    onSignedIn: () =>
      setLoading(router.preloadRoute({ to: '/' }).catch(() => undefined)),
  })

  useEffect(() => {
    if (session && !loading) {
      void navigate({ to: '/', replace: true })
    }
  }, [navigate, session, loading])

  const onArrived = useCallback(
    (page: HTMLElement | null) =>
      void walkIn(page, () => navigate({ to: '/', replace: true })),
    [navigate],
  )

  if (isCheckingSession) {
    return (
      <div className="p-6 text-sm text-muted-foreground">
        {t('signIn.checkingSession')}
      </div>
    )
  }

  if (session && !loading) {
    return null
  }

  const phase: SignInPhase = loading
    ? 'success'
    : flow.otpSentTo
      ? 'otp'
      : 'email'

  return (
    <SignInExperience
      {...flow}
      phase={phase}
      loading={loading ?? undefined}
      onArrived={onArrived}
      className="h-dvh w-full"
    />
  )
}
