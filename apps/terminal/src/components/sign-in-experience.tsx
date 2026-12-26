// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Email, code, in. Three coloured pages that wipe over each other, on
 * /sign-in, in the dialog inside the terminal, and full screen on a phone.
 *
 * The code tells how it is going by itself: its digits hop while it is
 * checked, fall out when it is wrong, and turn into the loading bar of the
 * last page when it is right.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  Check,
  ChevronLeft,
  CircleAlert,
  Lock,
  Mail,
} from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useTranslation } from 'react-i18next'
import { Link } from '@tanstack/react-router'

import { cn } from '@pairlens/ui/lib/utils'
import { Spinner } from '@pairlens/ui/components/ui/spinner'
import {
  InputOTP,
  InputOTPGroup,
  InputOTPSlot,
} from '@pairlens/ui/components/ui/input-otp'
import type { ReactNode } from 'react'

import { LegalNotice } from '@/components/legal-links'
import { shouldAutoFocusFields } from '@/components/sign-in-focus'
import { Bust } from '@/components/entry/bust'
import { EntryMark } from '@/components/entry/entry-mark'
import { ENTRY_TITLE, entryTitle } from '@/components/entry/entry-title'
import { Letters } from '@/components/chrome/letters'
import { dropOut, hopWhileWaiting, packInto } from '@/lib/motion/code-tiles'
import { fallIn, nod } from '@/lib/motion/fall-in'
import { middleWithin, spreadFrom } from '@/lib/motion/spread'
import { haptic } from '@/lib/haptics'
import { isStandalone, openExternalUrl } from '@/lib/platform'
import { checkUpdatePolicy } from '@/lib/update-policy'
import {
  INSTALL_PAGE,
  acceptMandatoryUpdate,
  updateButtonKey,
} from '@/lib/update-prompt'
import {
  setUpdateRun,
  useUpdateRequired,
  useUpdateStore,
} from '@/stores/update-store'

import '@/components/entry/entry.css'

const OTP_LENGTH = 6
/** How long "You're in." stays, once the bar is full. */
const HOLD_MS = 700
/** The page that is left stays put while the next one wipes over it. */
const WIPE_S = 0.6

export type SignInPhase = 'email' | 'otp' | 'success'

const ORDER: Array<SignInPhase> = ['email', 'otp', 'success']

const FIELD: Record<SignInPhase, string> = {
  email: 'bg-field-iris',
  otp: 'bg-field-cyan',
  success: 'bg-field-gold',
}

const TITLE =
  '-ml-[0.05em] font-display font-bold tracking-[-0.075em] text-balance'
const BODY =
  'font-medium text-[max(14px,calc(var(--u)*16.5))] leading-[1.4] @min-[640px]/entry:text-[max(14px,calc(var(--u)*19))]'
/** Where the words stand: in the corner of the page, or along the bottom. */
const CORNER =
  'absolute z-[3] @min-[640px]/entry:bottom-[calc(var(--u)*44)] @min-[640px]/entry:left-[calc(var(--u)*44)]'
const QUIET_LINK =
  'cursor-pointer font-semibold underline decoration-1 underline-offset-4 outline-hidden transition-opacity hover:opacity-70 focus-visible:ring-2 focus-visible:ring-ink disabled:cursor-default disabled:no-underline disabled:opacity-100'

/**
 * Autofocus is a pointer-device courtesy, not a universal one — see
 * `shouldAutoFocusFields` for why a touch device is better off without it.
 *
 * Resolved once per mount rather than at module scope: the answer only exists
 * in a browser, and reading it lazily keeps this module importable without one.
 *
 * Exported because the sign-in *dialog* has to answer the same question for
 * Base UI's own initial-focus move, which happens outside this component.
 */
export function useAutoFocusFields(): boolean {
  const [autoFocus] = useState(() =>
    shouldAutoFocusFields(
      typeof window === 'undefined' || typeof window.matchMedia !== 'function'
        ? null
        : (query) => window.matchMedia(query),
    ),
  )
  return autoFocus
}

type SignInExperienceProps = {
  phase: SignInPhase
  email: string
  otp: string
  otpSentTo: string | null
  errorMessage: string | null
  /** The code itself was refused: it is typed again from the start. */
  codeRefused: boolean
  isSendingOtp: boolean
  isVerifyingOtp: boolean
  resendSecondsLeft: number
  onEmailChange: (value: string) => void
  onOtpChange: (value: string) => void
  onSendOtp: () => void
  onVerify: () => void
  onBack: () => void
  onResend: () => void
  /** What "Loading your workspace…" waits for. */
  loading?: Promise<unknown>
  /** The code became the bar and the bar is full: go. Called once. */
  onArrived: (page: HTMLElement | null) => void
  /** Dialog only — dismisses instead of the page's "continue without" Link. */
  onSkip?: () => void
  /**
   * The security check's inline widget (`useSignInCheck().slot`). Rendered
   * outside the pages so one widget serves the first send and every resend.
   * Invisible unless Cloudflare asks for a click.
   */
  checkSlot?: ReactNode
  className?: string
}

export function SignInExperience(props: SignInExperienceProps) {
  const { checkSlot, className } = props
  // Too old for an account: there is no code to ask for, on any page but the
  // last, where the person is already in.
  const outdated = useUpdateRequired() && props.phase !== 'success'
  const phase = outdated ? 'email' : props.phase
  useEffect(() => {
    void checkUpdatePolicy()
  }, [])
  const stage = useRef<HTMLDivElement>(null)
  const step = ORDER.indexOf(phase)
  const [turn, setTurn] = useState({ step, count: 0, back: false })
  if (turn.step !== step) {
    setTurn({ step, count: turn.count + 1, back: step < turn.step })
  }

  return (
    <div
      ref={stage}
      className={cn('entry-stage relative overflow-clip', className)}
    >
      <div className="absolute inset-0 text-ink">
        <AnimatePresence initial={false}>
          <motion.section
            key={phase}
            data-page={phase}
            // It does not move: it only has to be there until it is covered.
            initial={false}
            exit={{ opacity: 0.999, transition: { duration: WIPE_S } }}
            data-back={turn.back ? '' : undefined}
            className={cn(
              'absolute inset-0 overflow-hidden',
              FIELD[phase],
              // The last page pours out of the code instead.
              phase !== 'success' && 'entry-wipe',
            )}
            style={{ zIndex: turn.count }}
          >
            {outdated ? (
              <UpdatePage onSkip={props.onSkip} />
            ) : phase === 'email' ? (
              <EmailPage {...props} />
            ) : phase === 'otp' ? (
              <CodePage {...props} />
            ) : (
              <InPage {...props} stage={stage} />
            )}
          </motion.section>
        </AnimatePresence>
        <EntryMark className="absolute top-[calc(var(--u)*30)] left-[calc(var(--u)*44)] z-[90] w-[max(96px,calc(var(--u)*134))] @max-[640px]/entry:hidden" />
        {phase !== 'success' && !outdated && (
          <div className="absolute right-4 bottom-4 z-[91] @max-[640px]/entry:top-16 @max-[640px]/entry:bottom-auto">
            {checkSlot}
          </div>
        )}
      </div>
    </div>
  )
}

// ── Your email ───────────────────────────────────────────────────────

const FIRST_BUST =
  'top-[calc(var(--u)*26)] left-[calc(50%-var(--u)*277)] w-[calc(var(--u)*560)] @min-[640px]/entry:top-auto @min-[640px]/entry:right-[calc(var(--u)*-100)] @min-[640px]/entry:bottom-[calc(var(--u)*-110)] @min-[640px]/entry:left-auto @min-[640px]/entry:w-[calc(var(--u)*980)]'
/** A sheet along the bottom of a phone, the corner of a wider page. */
const FIRST_SHEET =
  'inset-x-0 bottom-0 rounded-t-[30px] bg-cream px-[18px] pt-6 pb-[max(16px,env(safe-area-inset-bottom))] @min-[640px]/entry:right-auto @min-[640px]/entry:w-[calc(var(--u)*600)] @min-[640px]/entry:rounded-none @min-[640px]/entry:bg-transparent @min-[640px]/entry:p-0'

const CHIPS = [
  { id: 'passwordless', Icon: Mail },
  { id: 'local', Icon: Lock },
  { id: 'optional', Icon: Check },
] as const

function EmailPage({
  email,
  errorMessage,
  isSendingOtp,
  onEmailChange,
  onSendOtp,
  onSkip,
}: SignInExperienceProps) {
  const { t } = useTranslation()
  const title = t('signIn.heroTitle')
  const autoFocusFields = useAutoFocusFields()

  return (
    <>
      <Bust className={FIRST_BUST} />
      <form
        onSubmit={(event) => {
          event.preventDefault()
          onSendOtp()
        }}
        className={cn(CORNER, FIRST_SHEET)}
      >
        <FirstWords title={title}>{t('signIn.description')}</FirstWords>

        <label className="mt-[calc(var(--u)*18)] flex h-[max(52px,calc(var(--u)*68))] items-center rounded-[calc(var(--u)*21)] bg-ink pr-[calc(var(--u)*8)] pl-[calc(var(--u)*18)] text-cream focus-within:ring-2 focus-within:ring-ink focus-within:ring-offset-2 focus-within:ring-offset-transparent @min-[640px]/entry:mt-[calc(var(--u)*26)] @min-[640px]/entry:h-[max(46px,calc(var(--u)*76))] @min-[640px]/entry:pl-[calc(var(--u)*24)]">
          <span className="sr-only">{t('signIn.emailLabel')}</span>
          {/* Never under 16px: iOS Safari zooms the page into a focused field
              that is smaller, and shoves everything off centre with it. */}
          <input
            autoComplete="email"
            autoFocus={autoFocusFields}
            className="min-w-0 flex-1 bg-transparent font-display text-[max(16px,calc(var(--u)*21))] font-semibold tracking-[-0.04em] outline-none placeholder:text-cream/60 @min-[640px]/entry:text-[max(16px,calc(var(--u)*25))]"
            onChange={(event) => onEmailChange(event.target.value)}
            placeholder={t('signIn.emailPlaceholder')}
            required
            type="email"
            value={email}
          />
          <button
            type="submit"
            disabled={isSendingOtp}
            className="flex h-[calc(100%-var(--u)*16)] shrink-0 cursor-pointer items-center gap-2 rounded-[calc(var(--u)*15)] bg-cream px-[calc(var(--u)*20)] font-display text-[max(14px,calc(var(--u)*18))] font-semibold tracking-[-0.03em] text-ink outline-hidden transition-transform focus-visible:ring-2 focus-visible:ring-field-iris active:translate-y-0.5 disabled:cursor-default @min-[640px]/entry:text-[max(14px,calc(var(--u)*20))]"
          >
            {isSendingOtp && <Spinner className="size-4" />}
            {isSendingOtp ? t('signIn.sendingCode') : t('signIn.continue')}
          </button>
        </label>

        <Problem className="mt-3">{errorMessage}</Problem>

        <ul className="mt-[calc(var(--u)*15)] flex flex-wrap gap-x-[calc(var(--u)*18)] gap-y-1.5 text-[max(12.5px,calc(var(--u)*14))] font-semibold @min-[640px]/entry:mt-[calc(var(--u)*18)] @min-[640px]/entry:text-[max(12.5px,calc(var(--u)*15))]">
          {CHIPS.map(({ id, Icon }) => (
            <li
              key={id}
              className="flex items-center gap-1.5 whitespace-nowrap"
            >
              <Icon className="size-[1.15em]" strokeWidth={2.25} aria-hidden />
              {t(`signIn.chips.${id}`)}
            </li>
          ))}
        </ul>

        <Skip onSkip={onSkip} />
        <LegalNotice
          kind="signIn"
          className="mt-[calc(var(--u)*11)] text-[max(12px,calc(var(--u)*13.5))] leading-[1.4] font-medium text-ink [&_a]:text-ink [&_a]:decoration-ink/50 [&_a]:hover:decoration-ink"
        />
      </form>
    </>
  )
}

function FirstWords({
  title,
  children,
}: {
  title: string
  children: ReactNode
}) {
  return (
    <>
      <h1
        className={cn(TITLE, ENTRY_TITLE, 'entry-rise')}
        style={entryTitle(title, {
          page: { size: 118, width: 600, height: 410 },
          phone: { size: 62, width: 360, height: 170 },
        })}
      >
        {title}
      </h1>
      <p
        className={cn(
          BODY,
          'mt-[calc(var(--u)*13)] max-w-[42ch] text-pretty @min-[640px]/entry:mt-[calc(var(--u)*22)]',
        )}
      >
        {children}
      </p>
    </>
  )
}

/** The account is optional, and this is the way on without one. */
function Skip({ onSkip }: { onSkip?: () => void }) {
  const { t } = useTranslation()
  const className =
    'mt-[calc(var(--u)*16)] flex h-[max(44px,calc(var(--u)*54))] w-full cursor-pointer items-center justify-center gap-2.5 rounded-[calc(var(--u)*19)] bg-ink/9 px-4 font-display text-[max(15px,calc(var(--u)*18))] font-semibold tracking-[-0.035em] outline-hidden transition-[background-color,transform] hover:bg-ink/15 focus-visible:ring-2 focus-visible:ring-ink active:translate-y-[3px] @min-[640px]/entry:mt-[calc(var(--u)*22)] @min-[640px]/entry:h-[max(40px,calc(var(--u)*62))] @min-[640px]/entry:bg-ink/13 @min-[640px]/entry:text-[max(14px,calc(var(--u)*20))] @min-[640px]/entry:hover:bg-ink/20'

  return onSkip ? (
    <button type="button" className={className} onClick={onSkip}>
      {t('signIn.skip')}
    </button>
  ) : (
    <Link to="/" className={className}>
      {t('signIn.skip')}
      <ArrowRight className="size-[1.05em]" strokeWidth={2.5} aria-hidden />
    </Link>
  )
}

// ── Too old for an account ───────────────────────────────────────────

/**
 * In place of the email field while the App Server asks for a newer version.
 * It has to say how the update is going by itself: on /sign-in there are no
 * messages in the corner.
 */
function UpdatePage({ onSkip }: { onSkip?: () => void }) {
  const { t } = useTranslation()
  const run = useUpdateStore((s) => s.run)
  const working =
    run.step === 'checking' ||
    run.step === 'downloading' ||
    run.step === 'installing'
  // How an earlier try went is not news to whoever opens the page now.
  useEffect(() => {
    const { step } = useUpdateStore.getState().run
    if (step === 'not-ready' || step === 'failed') {
      setUpdateRun({ step: 'idle' })
    }
  }, [])

  return (
    <>
      <Bust className={FIRST_BUST} />
      <div className={cn(CORNER, FIRST_SHEET)}>
        <FirstWords title={t('updater.signInTitle')}>
          {t('updater.signInDesc')}
        </FirstWords>
        <button
          type="button"
          disabled={working}
          onClick={acceptMandatoryUpdate}
          className="mt-[calc(var(--u)*18)] flex h-[max(52px,calc(var(--u)*68))] w-full cursor-pointer items-center justify-center gap-2.5 rounded-[calc(var(--u)*21)] bg-ink px-4 font-display text-[max(16px,calc(var(--u)*21))] font-semibold tracking-[-0.035em] text-cream tabular-nums outline-hidden transition-transform focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2 active:translate-y-[3px] disabled:cursor-default @min-[640px]/entry:mt-[calc(var(--u)*26)] @min-[640px]/entry:h-[max(46px,calc(var(--u)*76))] @min-[640px]/entry:text-[max(16px,calc(var(--u)*25))]"
        >
          {working && <Spinner className="size-4" />}
          {run.step === 'downloading'
            ? `${t('updater.downloading')}${run.percent === null ? '' : ` ${run.percent}%`}`
            : run.step === 'installing'
              ? t('updater.installing')
              : t(updateButtonKey)}
        </button>
        {(run.step === 'not-ready' || run.step === 'failed') && (
          <>
            <Problem className="mt-3">
              {t(
                run.step === 'failed'
                  ? 'updater.installFailed'
                  : 'updater.notReadyTitle',
              )}
            </Problem>
            <p className="mt-1 text-[max(14px,calc(var(--u)*17))] leading-[1.4] font-medium">
              {t(
                isStandalone
                  ? 'updater.tryAgainOrDownload'
                  : 'updater.tryAgain',
              )}{' '}
              {isStandalone && (
                <button
                  type="button"
                  className={QUIET_LINK}
                  onClick={() => void openExternalUrl(INSTALL_PAGE)}
                >
                  {t('updater.download')}
                </button>
              )}
            </p>
          </>
        )}
        <Skip onSkip={onSkip} />
      </div>
    </>
  )
}

// ── The code ─────────────────────────────────────────────────────────

function CodePage({
  otp,
  otpSentTo,
  errorMessage,
  codeRefused,
  isSendingOtp,
  isVerifyingOtp,
  resendSecondsLeft,
  onOtpChange,
  onVerify,
  onBack,
  onResend,
}: SignInExperienceProps) {
  const { t } = useTranslation()
  const title = t('signIn.otpTitle')
  const autoFocusFields = useAutoFocusFields()
  const boxes = useRef<HTMLDivElement>(null)
  // A refused code is wiped, and the reason has to outlive it.
  const [refusal, setRefusal] = useState<string | null>(null)
  const tiles = () => [
    ...(boxes.current?.querySelectorAll('[data-slot=input-otp-slot]') ?? []),
  ]

  useEffect(() => {
    if (isVerifyingOtp) return hopWhileWaiting(tiles())
  }, [isVerifyingOtp])

  useLayoutEffect(() => {
    if (!codeRefused) return
    haptic('error')
    dropOut(tiles())
    setRefusal(errorMessage)
    onOtpChange('')
    boxes.current?.querySelector('input')?.focus()
  }, [codeRefused, errorMessage, onOtpChange])

  return (
    <>
      <Bust className="right-[calc(var(--u)*-100)] bottom-[calc(var(--u)*-110)] w-[calc(var(--u)*980)] @max-[640px]/entry:hidden" />
      <button
        type="button"
        onClick={onBack}
        aria-label={t('common.back')}
        className="absolute top-3 left-1 flex size-12 cursor-pointer items-center justify-center rounded-xl outline-hidden focus-visible:ring-2 focus-visible:ring-ink @min-[640px]/entry:hidden"
      >
        <ChevronLeft className="size-6" strokeWidth={2.25} aria-hidden />
      </button>
      <form
        onSubmit={(event) => {
          event.preventDefault()
          if (otp.trim().length < OTP_LENGTH || isVerifyingOtp) return
          onVerify()
        }}
        className={cn(
          CORNER,
          'inset-x-[18px] top-[calc(var(--u)*78)] @min-[640px]/entry:top-auto @min-[640px]/entry:right-auto @min-[640px]/entry:w-[calc(var(--u)*640)]',
        )}
      >
        <h1
          className={cn(TITLE, ENTRY_TITLE, 'entry-rise')}
          style={entryTitle(title, {
            page: { size: 118, width: 640, height: 310 },
            phone: { size: 78, width: 360, height: 170 },
          })}
        >
          {title}
        </h1>
        <p
          className={cn(
            BODY,
            'mt-[calc(var(--u)*15)] @min-[640px]/entry:mt-[calc(var(--u)*22)]',
          )}
        >
          {t('signIn.verifyDescription')}{' '}
          <span className="font-bold break-words">{otpSentTo}</span>
        </p>

        <div ref={boxes} className="mt-[calc(var(--u)*24)]">
          <InputOTP
            autoFocus={autoFocusFields}
            maxLength={OTP_LENGTH}
            aria-label={t('signIn.codeLabel')}
            onChange={(value) => {
              setRefusal(null)
              onOtpChange(value)
            }}
            value={otp}
            containerClassName="w-full"
          >
            <InputOTPGroup className="grid w-full grid-cols-6 gap-[calc(var(--u)*7)] rounded-none @min-[640px]/entry:gap-[calc(var(--u)*9)]">
              {Array.from({ length: OTP_LENGTH }, (_, index) => {
                const filled = index < otp.length
                return (
                  <InputOTPSlot
                    key={`${index}${filled}`}
                    index={index}
                    className={cn(
                      'h-[calc(var(--u)*84)] w-full rounded-[calc(var(--u)*17)] border-0 bg-ink/14 font-display text-[calc(var(--u)*48)] font-bold tracking-[-0.05em] first:rounded-l-[calc(var(--u)*17)] first:border-l-0 last:rounded-r-[calc(var(--u)*17)] data-[active=true]:bg-ink/26 data-[active=true]:ring-0 dark:bg-ink/14 dark:data-[active=true]:bg-ink/26 @min-[640px]/entry:h-[calc(var(--u)*116)] @min-[640px]/entry:rounded-[calc(var(--u)*22)] @min-[640px]/entry:text-[calc(var(--u)*70)] @min-[640px]/entry:first:rounded-l-[calc(var(--u)*22)] @min-[640px]/entry:last:rounded-r-[calc(var(--u)*22)] [&_.animate-caret-blink]:h-[1em] [&_.animate-caret-blink]:bg-ink',
                      filled &&
                        'entry-pop bg-ink text-cream data-[active=true]:bg-ink dark:bg-ink dark:data-[active=true]:bg-ink',
                    )}
                  />
                )
              })}
            </InputOTPGroup>
          </InputOTP>
        </div>

        <Problem className="mt-4">{refusal ?? errorMessage}</Problem>
        <p className="sr-only" role="status">
          {isVerifyingOtp ? t('signIn.signingIn') : ''}
        </p>

        <div className="mt-[calc(var(--u)*20)] flex flex-wrap gap-x-[calc(var(--u)*26)] gap-y-2 text-[max(14px,calc(var(--u)*16))] font-medium">
          <button
            type="button"
            className={QUIET_LINK}
            disabled={isSendingOtp || resendSecondsLeft > 0}
            onClick={() => {
              setRefusal(null)
              onResend()
            }}
          >
            {isSendingOtp
              ? t('signIn.sendingCode')
              : resendSecondsLeft > 0
                ? t('signIn.resendCodeTimer', { seconds: resendSecondsLeft })
                : t('signIn.resendCode')}
          </button>
          <span>
            {t('signIn.wrongEmail')}{' '}
            <button type="button" className={QUIET_LINK} onClick={onBack}>
              {t('signIn.changeIt')}
            </button>
          </span>
        </div>
      </form>
    </>
  )
}

// ── In ───────────────────────────────────────────────────────────────

function InPage({
  loading,
  onArrived,
  stage,
}: SignInExperienceProps & { stage: React.RefObject<HTMLDivElement | null> }) {
  const { t } = useTranslation()
  const page = useRef<HTMLDivElement>(null)
  const title = useRef<HTMLHeadingElement>(null)
  const bar = useRef<HTMLDivElement>(null)
  const fill = useRef<HTMLElement>(null)
  const arrived = useRef(false)

  const arrive = useRef(() => {})
  arrive.current = () => {
    if (arrived.current) return
    arrived.current = true
    onArrived(stage.current)
  }

  useLayoutEffect(() => {
    const here = page.current
    const boxes = stage.current?.querySelector('[data-slot=input-otp-group]')
    const section = here?.parentElement
    if (section && boxes) spreadFrom(section, middleWithin(boxes, section))
  }, [stage])

  useEffect(() => {
    let live = true
    let hold: ReturnType<typeof setTimeout>
    // A frame later, so a mount that is undone at once has done nothing.
    const start = requestAnimationFrame(() => {
      haptic('success')
      const bust = page.current?.querySelector<HTMLElement>('[data-bust]')
      if (title.current) {
        void fallIn(title.current, 160).then(() => live && nod(bust))
      }
      if (!bar.current || !fill.current) return
      const tiles = [
        ...(stage.current?.querySelectorAll<HTMLElement>(
          '[data-slot=input-otp-slot]',
        ) ?? []),
      ]
      void packInto(
        tiles,
        bar.current,
        fill.current,
        loading ?? Promise.resolve(),
      ).then(() => {
        if (live) hold = setTimeout(() => arrive.current(), HOLD_MS)
      })
    })
    return () => {
      live = false
      cancelAnimationFrame(start)
      clearTimeout(hold)
    }
  }, [loading, stage])

  return (
    <div ref={page} className="absolute inset-0">
      <Bust className="bottom-[calc(var(--u)*-198)] left-[calc(50%-var(--u)*329)] w-[calc(var(--u)*700)] origin-bottom @min-[640px]/entry:right-[calc(var(--u)*-230)] @min-[640px]/entry:bottom-[calc(var(--u)*-330)] @min-[640px]/entry:left-auto @min-[640px]/entry:w-[calc(var(--u)*1240)]" />
      <div
        data-leaves=""
        className={cn(
          CORNER,
          'inset-x-[18px] top-[calc(var(--u)*44)] @min-[640px]/entry:top-auto @min-[640px]/entry:right-auto @min-[640px]/entry:w-[calc(var(--u)*600)]',
        )}
      >
        <h1
          ref={title}
          className={cn(
            TITLE,
            ENTRY_TITLE,
            '[&_[data-letter]]:origin-[50%_86%]',
          )}
          style={entryTitle(t('signIn.successTitle'), {
            page: { size: 190, width: 600, height: 335 },
            phone: { size: 128, width: 360, height: 230 },
          })}
        >
          <Letters>{t('signIn.successTitle')}</Letters>
        </h1>
        <p className={cn(BODY, 'mt-[calc(var(--u)*22)]')}>
          {t('signIn.successSub')}
        </p>
        <div
          ref={bar}
          className="mt-[calc(var(--u)*24)] h-[calc(var(--u)*14)] overflow-hidden rounded-full bg-ink/16 @min-[640px]/entry:mt-[calc(var(--u)*34)]"
        >
          <i
            ref={fill}
            className="block h-full rounded-full bg-ink transition-[width] duration-150"
            style={{ width: '0%' }}
          />
        </div>
        <button
          type="button"
          onClick={() => arrive.current()}
          className="mt-[calc(var(--u)*22)] inline-flex h-[max(40px,calc(var(--u)*62))] cursor-pointer items-center gap-2.5 rounded-[calc(var(--u)*20)] bg-ink px-[calc(var(--u)*26)] font-display text-[max(14px,calc(var(--u)*20))] font-semibold tracking-[-0.035em] text-cream outline-hidden transition-transform focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2 active:translate-y-[3px] @max-[640px]/entry:hidden"
        >
          {t('signIn.open')}
          <ArrowRight className="size-[1.05em]" strokeWidth={2.5} aria-hidden />
        </button>
      </div>
      <button
        type="button"
        onClick={() => arrive.current()}
        className="absolute inset-x-4 bottom-[max(22px,env(safe-area-inset-bottom))] z-[4] flex h-[calc(var(--u)*60)] cursor-pointer items-center justify-center rounded-[calc(var(--u)*18)] bg-ink font-display text-[calc(var(--u)*21)] font-semibold tracking-[-0.035em] text-cream active:translate-y-[3px] @min-[640px]/entry:hidden"
      >
        {t('signIn.open')}
      </button>
    </div>
  )
}

/** On these grounds red cannot be read, so the sign says it. */
function Problem({
  children,
  className,
}: {
  children: string | null
  className?: string
}) {
  if (!children) return null
  return (
    <p
      role="alert"
      className={cn(
        'flex items-start gap-2 text-[max(14px,calc(var(--u)*17))] leading-[1.35] font-bold',
        className,
      )}
    >
      <CircleAlert
        className="mt-[0.12em] size-[1.1em] shrink-0"
        strokeWidth={2.5}
        aria-hidden
      />
      {children}
    </p>
  )
}
