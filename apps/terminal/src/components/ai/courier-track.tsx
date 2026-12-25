// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Where a key runs while it is checked: the assistant on the left, the
 * provider on the right. `lib/motion/courier.ts` moves the parts.
 *
 * Laid over the field the key was typed into, it stays out of sight until the
 * courier starts. `alone` is for a sign-in that ends in another window: there
 * is no field, so it is a strip of its own and runs from the moment it shows.
 */
import { useEffect, useImperativeHandle, useRef } from 'react'
import { KeyRound, Monitor } from 'lucide-react'

import { cn } from '@pairlens/ui/lib/utils'

import type { Ref } from 'react'
import type { Courier } from '@/lib/motion/courier'
import { courier } from '@/lib/motion/courier'
import { whenSeen } from '@/lib/motion/when-seen'
import './ai-connect.css'

export function CourierTrack({
  ref,
  logo,
}: {
  ref: Ref<HTMLSpanElement>
  /** The provider's logo. Without one it is the computer on the desk. */
  logo?: string
}) {
  return (
    <span aria-hidden className="courier" ref={ref}>
      <span data-part="assistant" />
      <span data-part="line" />
      <span data-part="provider">
        {logo ? <img alt="" src={logo} /> : <Monitor strokeWidth={2.25} />}
      </span>
      <span data-part="key">
        <KeyRound strokeWidth={2.25} />
      </span>
    </span>
  )
}

export type WaitingHandle = {
  /**
   * Plays the provider jumping into the assistant, once somebody is there to
   * see it. Resolves when it has, and at once when the strip goes away.
   */
  accept: () => Promise<void>
  /** The assistant on the strip, which is where the provider ends up. */
  home: () => Element | null
}

/** The assistant on a track. */
export const assistantOn = (track: Element | null): Element | null =>
  track?.querySelector('[data-part="assistant"]') ?? null

export function CourierWaiting({
  ref,
  logo,
  className,
}: {
  ref?: Ref<WaitingHandle>
  logo?: string
  className?: string
}) {
  const track = useRef<HTMLSpanElement>(null)
  const run = useRef<Courier | null>(null)
  const gone = useRef<(() => void) | null>(null)
  useEffect(() => {
    if (track.current) run.current = courier(track.current)
    return () => {
      run.current?.stop()
      gone.current?.()
    }
  }, [])
  useImperativeHandle(ref, () => ({
    accept: () =>
      new Promise((resolve) => {
        gone.current = resolve
        void whenSeen()
          .then(() => run.current?.accept())
          .then(resolve)
      }),
    home: () => assistantOn(track.current),
  }))
  return (
    <div className={cn('courier-strip', className)}>
      <CourierTrack logo={logo} ref={track} />
    </div>
  )
}
