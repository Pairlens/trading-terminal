// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@pairlens/ui/components/ui/dialog'

import type { SignInPhase } from '@/components/sign-in-experience'
import {
  SignInExperience,
  useAutoFocusFields,
} from '@/components/sign-in-experience'
import { useOptimisticSession } from '@/lib/session'
import { useSignInFlow } from '@/hooks/use-sign-in-flow'

type SignInDialogProps = {
  children: React.ReactNode
}

// A note on focus: this dialog can open above a vaul bottom sheet whose stray
// Radix focus trap steals carets (vaul 1.1.2 never forwards `modal={false}`).
// The release lives in the shared `DialogContent` itself now — see
// packages/ui/src/lib/use-release-sheet-focus-traps.ts for the full account.
export function SignInDialog({ children }: SignInDialogProps) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const { session } = useOptimisticSession()
  // A fresh sign-in holds the dialog for "You're in." before it closes.
  const [celebrating, setCelebrating] = useState(false)
  const autoFocusFields = useAutoFocusFields()
  const flow = useSignInFlow({ onSignedIn: () => setCelebrating(true) })
  const close = useCallback(() => setOpen(false), [])

  // Signed in from elsewhere (another tab, /sign-in): nothing to celebrate.
  useEffect(() => {
    if (session && open && !celebrating) {
      setOpen(false)
    }
  }, [session, open, celebrating])

  const openFresh = () => {
    setCelebrating(false)
    flow.reset()
    setOpen(true)
  }

  const phase: SignInPhase = celebrating
    ? 'success'
    : flow.otpSentTo
      ? 'otp'
      : 'email'

  return (
    <>
      <span onClick={openFresh}>{children}</span>
      <Dialog open={open} onOpenChange={setOpen}>
        {/* `initialFocus={false}` on a touch device: Base UI moves focus to
            the first tabbable element — the email field — when the dialog
            opens, and a field focused with no user gesture behind it is a
            field iOS will not raise the keyboard for. Worse, the tap that
            should fix that lands on an element that is already
            `document.activeElement`, so it fires no focus event and raises no
            keyboard either. Pointer devices keep the courtesy. */}
        <DialogContent
          className="block h-[min(560px,calc(100dvh-2rem))] gap-0 overflow-clip rounded-[24px] p-0 max-md:h-dvh max-md:max-w-none max-md:rounded-none md:max-w-[min(880px,calc(100%-2rem))]"
          initialFocus={autoFocusFields}
          showCloseButton={false}
        >
          <DialogTitle className="sr-only">{t('nav.signIn')}</DialogTitle>
          <DialogDescription className="sr-only">
            {t('signIn.dialogDescription')}
          </DialogDescription>
          <SignInExperience
            {...flow}
            phase={phase}
            onSkip={close}
            onArrived={close}
            className="size-full"
          />
        </DialogContent>
      </Dialog>
    </>
  )
}
