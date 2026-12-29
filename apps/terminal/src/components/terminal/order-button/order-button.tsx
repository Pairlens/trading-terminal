// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The button that spends money.
 *
 * One control for every surface that commits an order: press and hold on the
 * desktop, slide on the phone, a plain click for people who asked for one in
 * Settings. What it does under the hand lives in `order-button-motion.ts`;
 * this file owns the words, the colour and the promise it waits on.
 *
 * Three tones. Buy and sell are the two colours that mean money. Paper is
 * cream, the colour of everything that moves none.
 */
import {
  useCallback,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowRight } from 'lucide-react'
import { cn } from '@pairlens/ui'
import { Spinner } from '@pairlens/ui/components/ui/spinner'

import { createOrderButtonMotion } from './order-button-motion'
import type { OrderButtonMotionOptions } from './order-button-motion'
import type { CSSProperties, Ref } from 'react'

import { useTradeConfirmMode } from '@/hooks/use-trade-confirm'
import { tradeButtonInk } from '@/lib/trade-button-ink'

export type OrderButtonTone = 'buy' | 'sell' | 'paper'

/** For the keys that place an order. See `lib/orders/order-keys.ts`. */
export type OrderButtonHandle = {
  /** False while a hand is on the button or an order is on its way. */
  free: () => boolean
  /** Sends, unless the button is disabled or not free. Says whether it did. */
  press: () => boolean
}

export type OrderButtonProps = {
  /** What it does, in the button: "Buy BTC". */
  label: string
  tone: OrderButtonTone
  /** Where a hold becomes an order. Ignored in click mode. */
  holdMs: number
  disabled?: boolean
  /** The phone's version: slide a handle across instead of holding. */
  slide?: boolean
  /**
   * A click is not enough, whatever the setting says: somebody else's program
   * chose this moment, and a click that was on its way to the chart must not
   * become an order.
   */
  alwaysHold?: boolean
  /** Said once the venue has taken the order: "Sent to OKX". */
  sentLabel: string
  /** Said while a slow venue makes up its mind. */
  waitLabel?: string
  /** The line underneath. Replaced while the button is held. */
  hint?: string
  className?: string
  /**
   * Sends the order. Resolves true when the venue took it and false when it
   * was refused, by the venue or by one of our own guards: the button only
   * ever says "sent" about an order that was.
   */
  onConfirm: (byKey: boolean) => Promise<boolean>
  /** The finish has played after a placed order. Show the receipt now. */
  onDone?: (byKey: boolean) => void
  ref?: Ref<OrderButtonHandle>
}

/** Letters the way a reader counts them, so an accent never jumps alone. */
function lettersOf(text: string): Array<string> {
  const Segmenter = (Intl as { Segmenter?: typeof Intl.Segmenter }).Segmenter
  if (!Segmenter) return Array.from(text)
  return Array.from(
    new Segmenter(undefined, { granularity: 'grapheme' }).segment(text),
    (part) => part.segment,
  )
}

function Letters({ text }: { text: string }) {
  return lettersOf(text).map((letter, i) => (
    <b key={i}>{letter === ' ' ? '\u00a0' : letter}</b>
  ))
}

export function OrderButton({
  label,
  tone,
  holdMs,
  disabled = false,
  slide = false,
  alwaysHold = false,
  sentLabel,
  waitLabel,
  hint,
  className,
  onConfirm,
  onDone,
  ref,
}: OrderButtonProps) {
  const { t } = useTranslation()
  const [confirmMode] = useTradeConfirmMode()
  const gesture =
    confirmMode === 'click' && !alwaysHold
      ? 'click'
      : slide
        ? 'slide'
        : ('hold' as const)
  const [held, setHeld] = useState(false)
  const [tipping, setTipping] = useState(false)
  const [sending, setSending] = useState(false)

  // The motion engine outlives renders and reads whatever is current: the
  // ticket rebuilds its handlers on every keystroke in the amount.
  const latest = useRef<OrderButtonMotionOptions | null>(null)
  const motion = useMemo(
    () =>
      createOrderButtonMotion(() => latest.current as OrderButtonMotionOptions),
    [],
  )
  latest.current = {
    gesture,
    holdMs,
    disabled: disabled || sending,
    onHold: setHeld,
    onTip: setTipping,
    onFull: (byKey) => {
      setSending(true)
      void onConfirm(byKey)
        .catch(() => false)
        .then((placed) => {
          motion.settle(placed ? 'placed' : 'refused')
          if (!placed) setSending(false)
        })
    },
    onDone: (byKey) => {
      setSending(false)
      motion.reset()
      onDone?.(byKey)
    },
  }
  useImperativeHandle(
    ref,
    () => ({
      free: motion.free,
      press: () => !disabled && motion.press(),
    }),
    [motion, disabled],
  )

  const attach = useCallback(
    (node: HTMLButtonElement | null) => motion.attach(node),
    [motion],
  )

  const pressAndHold = t('terminal.trade.pressAndHold')
  const long = label.length > 30 ? '2' : label.length > 21 ? '1' : undefined
  const waiting = waitLabel ?? t('terminal.trade.submitting')

  return (
    <div className={className}>
      <button
        type="button"
        ref={attach}
        // Not `disabled` while an order is out: the finish is still playing on
        // it, and a disabled button drops its colour and its focus.
        disabled={disabled && !sending}
        aria-busy={sending || undefined}
        aria-label={sending ? waiting : label}
        data-tone={tone}
        data-gesture={gesture}
        data-long={long}
        className="order-button"
        style={
          tone === 'paper'
            ? undefined
            : ({
                '--ob-on': tradeButtonInk(tone === 'buy' ? '--up' : '--down'),
              } as CSSProperties)
        }
      >
        <span data-ob-row="" aria-hidden>
          <Letters text={label} />
        </span>
        {gesture === 'hold' && (
          <span data-ob-tip="" aria-hidden>
            {lettersOf(pressAndHold).map((letter, i) => (
              <b key={i} style={{ transitionDelay: `${i * 11}ms` }}>
                {letter === ' ' ? '\u00a0' : letter}
              </b>
            ))}
          </span>
        )}
        <span data-ob-fill="" aria-hidden>
          <span data-ob-row="">
            <Letters text={label} />
          </span>
        </span>
        {gesture === 'slide' && (
          <span data-ob-handle="" aria-hidden>
            <ArrowRight className="size-[26px]" strokeWidth={2.5} />
          </span>
        )}
        <span data-ob-done="" aria-hidden>
          <span data-ob-state="wait">
            <Spinner className="size-4" />
            {waiting}
          </span>
          <span data-ob-state="sent">
            <svg
              data-ob-check=""
              width={slide ? 26 : 20}
              height={slide ? 26 : 20}
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={3}
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path pathLength={1} d="M4.5 12.5l5 5L19.5 7" />
            </svg>
            <span data-ob-sent="">{sentLabel}</span>
          </span>
        </span>
      </button>
      <span role="status" className="sr-only">
        {tipping ? t('terminal.trade.pressAndHoldSpoken') : ''}
      </span>
      {hint ? (
        <p
          className={cn(
            'mt-2 text-xs leading-snug text-muted-foreground',
            slide && 'mt-[11px] text-[13px]',
          )}
        >
          {held && gesture !== 'click' ? t('terminal.trade.letGo') : hint}
        </p>
      ) : null}
    </div>
  )
}
