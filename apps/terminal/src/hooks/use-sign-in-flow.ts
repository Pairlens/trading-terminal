// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useCallback, useEffect, useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { track } from '@/lib/analytics-events'

import { appServerHost, authClient } from '@/lib/auth-client'
import { useResendTimer } from '@/hooks/use-resend-timer'
import { useSignInCheck } from '@/hooks/use-sign-in-check'
import { sendSignInCode } from '@/lib/sign-in-check/send-code'

const OTP_LENGTH = 6

/**
 * A request that never reached the App Server surfaces as the browser's own
 * transport error — "fetch failed" in Chrome, "Load failed" in WebKit — which
 * tells the user nothing about what to do. Name the host instead, so an
 * unreachable server, an offline machine, and a rejected code read as three
 * different problems.
 */
const NETWORK_ERROR_PATTERN =
  /fetch failed|failed to fetch|load failed|network ?error|networkerror/i

const isNetworkError = (error: Error) =>
  NETWORK_ERROR_PATTERN.test(error.message)

/** What the App Server says about a code, as the texts of ours it stands for. */
const REFUSED = {
  INVALID_OTP: 'signIn.errors.wrongCode',
  OTP_EXPIRED: 'signIn.errors.expired',
  TOO_MANY_ATTEMPTS: 'signIn.errors.tooMany',
} as const

class CodeRefusedError extends Error {
  constructor(
    readonly code: keyof typeof REFUSED,
    message: string,
  ) {
    super(message)
  }
}

type UseSignInFlowOptions = {
  /** Called once the OTP verifies — celebrate, navigate, close the dialog. */
  onSignedIn?: () => void
}

/**
 * The email → OTP sign-in state machine shared by /sign-in and the sign-in
 * dialog: send-code + verify mutations, resend timer, and auto-submit once
 * the sixth digit lands.
 */
export function useSignInFlow({ onSignedIn }: UseSignInFlowOptions = {}) {
  const { t } = useTranslation()
  const { secondsLeft, startTimer } = useResendTimer()
  const check = useSignInCheck()
  const [email, setEmail] = useState('')
  const [otp, setOtp] = useState('')
  const [otpSentTo, setOtpSentTo] = useState<string | null>(null)
  const [lastAutoSubmittedOtp, setLastAutoSubmittedOtp] = useState<
    string | null
  >(null)

  const sendOtp = useMutation({
    mutationFn: async () => {
      const value = email.trim()
      if (!value) {
        throw new Error('Email is required')
      }

      await sendSignInCode(value, check)
      return value
    },
    onSuccess: (value) => {
      track('otp_requested')
      setEmail(value)
      setOtpSentTo(value)
      setOtp('')
      setLastAutoSubmittedOtp(null)
      signIn.reset()
      startTimer()
    },
  })

  const signIn = useMutation({
    mutationFn: async () => {
      const verifiedEmail = (otpSentTo ?? email).trim()
      if (!verifiedEmail) {
        throw new Error('Email is required')
      }

      const value = otp.trim()
      if (!value) {
        throw new Error('Verification code is required')
      }

      const result = await authClient.signIn.emailOtp({
        email: verifiedEmail,
        otp: value,
      })

      if (result.error) {
        const message = result.error.message ?? ''
        const code = result.error.code
        throw code && code in REFUSED
          ? new CodeRefusedError(code as keyof typeof REFUSED, message)
          : new Error(message)
      }
    },
    onSuccess: () => {
      track('signed_in')
      onSignedIn?.()
    },
  })

  const isVerifyingOtp = signIn.isPending
  const triggerSignIn = signIn.mutate
  const forgetRefusal = signIn.reset

  const describe = (error: Error, fallback: string): string => {
    if (error instanceof CodeRefusedError) return t(REFUSED[error.code])
    if (isNetworkError(error)) {
      return t('signIn.errors.unreachable', { host: appServerHost })
    }
    return error.message.trim() || fallback
  }

  const onOtpChange = useCallback(
    (value: string) => {
      forgetRefusal()
      setOtp(value)
    },
    [forgetRefusal],
  )

  useEffect(() => {
    if (!otpSentTo) {
      return
    }

    const value = otp.trim()
    if (value.length < OTP_LENGTH) {
      if (lastAutoSubmittedOtp !== null) {
        setLastAutoSubmittedOtp(null)
      }
      return
    }

    if (isVerifyingOtp) {
      return
    }

    if (lastAutoSubmittedOtp === value) {
      return
    }

    setLastAutoSubmittedOtp(value)
    triggerSignIn()
  }, [isVerifyingOtp, lastAutoSubmittedOtp, otp, otpSentTo, triggerSignIn])

  return {
    email,
    otp,
    otpSentTo,
    /** The inline security check; mount it for the whole flow. */
    checkSlot: check.slot,
    errorMessage: signIn.isError
      ? describe(signIn.error, t('signIn.errors.signIn'))
      : sendOtp.isError
        ? describe(sendOtp.error, t('signIn.errors.send'))
        : null,
    /** The digits were wrong, not the way to the server: type them again. */
    codeRefused: signIn.error instanceof CodeRefusedError,
    isSendingOtp: sendOtp.isPending,
    isVerifyingOtp,
    resendSecondsLeft: secondsLeft,
    onEmailChange: (value: string) => {
      if (sendOtp.isError) {
        sendOtp.reset()
      }
      setEmail(value)
    },
    onOtpChange,
    onSendOtp: () => sendOtp.mutate(),
    onVerify: () => triggerSignIn(),
    onBack: () => {
      setOtp('')
      setOtpSentTo(null)
      setLastAutoSubmittedOtp(null)
      sendOtp.reset()
      signIn.reset()
    },
    onResend: () => sendOtp.mutate(),
    reset: () => {
      setEmail('')
      setOtp('')
      setOtpSentTo(null)
      setLastAutoSubmittedOtp(null)
      sendOtp.reset()
      signIn.reset()
    },
  }
}
