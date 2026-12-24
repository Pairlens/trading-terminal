// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** Where a key goes, next to the fields it is typed in. */
import { useCallback, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { TriangleAlert } from 'lucide-react'

import { cn } from '@pairlens/ui'

import type { FormEvent, Ref, RefObject } from 'react'
import { isStandalone } from '@/lib/platform'
import { dotsOf, giveBack, pourInto, tug } from '@/lib/motion/key-lock'
import { shake } from '@/lib/motion/travel'

export function KeyKeep({
  title,
  fill,
  error,
  lockRef,
}: {
  title: string
  fill: string
  /** Why it was not saved. */
  error?: string
  lockRef: Ref<SVGSVGElement>
}) {
  const { t } = useTranslation()
  // The clause that matters most stands out, wherever a language puts it.
  const detail = isStandalone
    ? t('accounts.storedSecurelyDetail')
    : t('accounts.storedSecurelyDetailBrowser')
  const never = t('accounts.storedSecurelyNever')
  const at = detail.indexOf(never)

  return (
    <div
      className={cn(
        'flex gap-3.5 rounded-2xl p-4 md:min-h-[330px] md:flex-col md:justify-between md:gap-6 md:p-5',
        fill,
      )}
    >
      <Lock ref={lockRef} />
      <div>
        <p className="font-display text-lg leading-[1.05] font-bold tracking-[-0.04em] text-balance md:text-[30px] md:leading-[0.98] md:tracking-[-0.055em]">
          {title}
        </p>
        <p className="mt-1.5 text-[13px] leading-[1.42] font-medium md:mt-[11px] md:text-[13.5px]">
          {at < 0 ? (
            detail
          ) : (
            <>
              {detail.slice(0, at)}
              <strong className="font-bold">{never}</strong>
              {detail.slice(at + never.length)}
            </>
          )}
        </p>
        <p role="alert" className="text-sm leading-[1.35] font-semibold">
          {error && (
            <span className="mt-3 flex gap-2 rounded-xl bg-ink px-3 py-2.5 text-cream">
              <TriangleAlert className="mt-px size-4 shrink-0" aria-hidden />
              {error}
            </span>
          )}
        </p>
      </div>
    </div>
  )
}

/** A lock whose shackle swings open while `data-open` is on it. */
function Lock({ ref }: { ref: Ref<SVGSVGElement> }) {
  return (
    <svg
      ref={ref}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className="group/lock size-7 shrink-0 md:size-11 origin-[50%_60%] overflow-visible"
    >
      <path
        d="M7 11V7a5 5 0 0 1 10 0v4"
        className="origin-[17px_11px] transition-transform duration-200 ease-knob [transform-box:view-box] group-data-open/lock:-translate-y-[1.6px] group-data-open/lock:rotate-[26deg]"
      />
      <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
      <circle
        data-keyhole
        cx="12"
        cy="16.5"
        r="1.1"
        fill="currentColor"
        stroke="none"
      />
    </svg>
  )
}

/**
 * Save a form whose keys go into the lock.
 *
 * The saving starts first. The key pours in while it runs, and if it takes
 * longer the lock tugs at itself until there is an answer. `pouring` is true
 * for all of that: the finished card waits for it.
 */
export function useKeySave(save: (event: FormEvent) => Promise<boolean>): {
  lockRef: RefObject<SVGSVGElement | null>
  layerRef: RefObject<HTMLDivElement | null>
  pouring: boolean
  submit: (event: FormEvent<HTMLFormElement>) => void
} {
  const lockRef = useRef<SVGSVGElement>(null)
  const layerRef = useRef<HTMLDivElement>(null)
  const busy = useRef(false)
  const [pouring, setPouring] = useState(false)

  const submit = useCallback(
    (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault()
      if (busy.current) return
      const lock = lockRef.current
      const layer = layerRef.current
      const form = event.currentTarget
      const fields = [
        ...form.querySelectorAll<HTMLInputElement>('[data-secret]'),
      ]
      // Measured before saving starts: a saved key leaves its field at once.
      const dots = layer ? dotsOf(fields, layer) : []
      const saved = save(event)
      busy.current = true
      setPouring(true)

      void (async () => {
        try {
          // An empty field is answered in no time, and pours nothing.
          const early = await Promise.race([
            saved,
            new Promise<null>((done) =>
              requestAnimationFrame(() => done(null)),
            ),
          ])
          if (early === false) {
            shake(lock)
            return
          }
          const hole = lock?.querySelector('[data-keyhole]')
          if (lock && hole && layer) {
            await pourInto(lock, hole, layer, fields, dots)
          }
          const stop = lock ? tug(lock) : () => undefined
          const ok = await saved.finally(stop)
          if (!ok) giveBack(lock, fields)
        } finally {
          busy.current = false
          setPouring(false)
        }
      })()
    },
    [save],
  )

  return { lockRef, layerRef, pouring, submit }
}
