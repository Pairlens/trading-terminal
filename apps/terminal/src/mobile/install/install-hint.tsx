// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A card over the tab bar that offers the Home Screen, to somebody who came
 * back. When it may come is in `hint-pacing.ts`; here is only whether the
 * floor is free. Never over the ticket: nothing stands on top of an order.
 */
import { memo, useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { useMobileActions, useMobileNav } from '../mobile-focus-context'
import { openFrom } from '../lib/open-from'
import { PRESS } from '../primitives/press'
import { isHintDue, markHintShown } from './hint-pacing'
import { AppIcon } from './install-film'
import { useInstallWay } from './install-prompt'
import type { MobileTab } from '../mobile-focus-context'
import { useTipOnScreen } from '@/components/onboarding/use-section-tour'
import { track } from '@/lib/analytics-events'
import {
  isNewProfile,
  useFirstRunSettled,
  useGetStartedDismissed,
} from '@/lib/first-run'

const LOOK_EVERY_MS = 15 * 1000
const LEAVE_MS = 200
const SESSION_STARTED_AT = Date.now()

const PLACES: ReadonlySet<MobileTab> = new Set([
  'chart',
  'watchlist',
  'discover',
])

export const InstallHint = memo(function InstallHint() {
  const { t } = useTranslation()
  const way = useInstallWay()
  const { activeTab, overlays } = useMobileNav()
  const { pushOverlay } = useMobileActions()
  const settled = useFirstRunSettled()
  const checklistGone = useGetStartedDismissed()
  const tip = useTipOnScreen()
  /** `under`: the guide grew out of it, and goes back into it when closed. */
  const [card, setCard] = useState<'away' | 'up' | 'under' | 'leaving'>('away')

  const free =
    way !== null &&
    settled &&
    (checklistGone || !isNewProfile()) &&
    !tip &&
    overlays.length === 0 &&
    PLACES.has(activeTab)
  const freeRef = useRef(free)
  freeRef.current = free
  const wayRef = useRef(way)
  wayRef.current = way

  useEffect(() => {
    if (card !== 'away') return
    const timer = window.setInterval(() => {
      if (!freeRef.current || !wayRef.current) return
      if (document.visibilityState !== 'visible') return
      if (document.querySelector('[role="dialog"]:not([aria-hidden="true"])'))
        return
      if (!isHintDue(SESSION_STARTED_AT)) return
      markHintShown()
      track('install_hint_shown', { way: wayRef.current })
      setCard('up')
    }, LOOK_EVERY_MS)
    return () => window.clearInterval(timer)
  }, [card])

  const covered = overlays.length > 0
  const coveredRef = useRef(covered)
  useEffect(() => {
    if (coveredRef.current && !covered) {
      setCard((was) => (was === 'under' ? 'leaving' : was))
    }
    coveredRef.current = covered
  }, [covered])

  useEffect(() => {
    if (card !== 'leaving') return
    const timer = window.setTimeout(() => setCard('away'), LEAVE_MS)
    return () => window.clearTimeout(timer)
  }, [card])

  if (card === 'away' || (card !== 'under' && !free)) return null

  return (
    <section
      aria-label={t('mobile.install.offerTitle')}
      className="install-hint fixed inset-x-2 z-[46]"
      data-leaving={card === 'leaving' ? '' : undefined}
      inert={card !== 'up'}
    >
      <button
        className="pl-press flex w-full items-center gap-3.5 rounded-[24px] bg-field-cyan py-3 pr-14 pl-3 text-left text-ink"
        onClick={(event) => {
          openFrom(event.currentTarget)
          pushOverlay({ kind: 'install', from: 'hint' })
          setCard('under')
        }}
        type="button"
        {...PRESS}
      >
        <AppIcon className="size-[58px]" />
        <span className="min-w-0">
          <b className="block font-display text-[21px] leading-[1.02] font-semibold tracking-[-0.045em] text-balance">
            {t('mobile.install.offerTitle')}
          </b>
          <span className="mt-1 block text-sm leading-[1.3] font-medium text-pretty">
            {t('mobile.install.offerBody')}
          </span>
        </span>
      </button>
      <button
        aria-label={t('common.dismiss')}
        className="pl-press-soft absolute top-1 right-1 flex size-11 items-center justify-center rounded-xl text-ink"
        onClick={() => setCard('leaving')}
        type="button"
        {...PRESS}
      >
        <X aria-hidden className="size-[19px] stroke-[2.25]" />
      </button>
    </section>
  )
})
