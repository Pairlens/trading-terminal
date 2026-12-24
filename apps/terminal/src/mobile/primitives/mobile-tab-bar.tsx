// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The five tabs.
 *
 * The one you are on is a raised block with its name; the others are their
 * icons. The assistant is always its iris bubble, and when it is the one, the
 * block is iris and the bubble ink. Nothing else in the bar has a colour.
 *
 * The block is ONE element that is laid under whichever tab is on, so a press
 * can walk it over instead of switching one background off and another on
 * (`stage/tab-tricks.ts`).
 */
import { memo, useCallback, useLayoutEffect, useMemo, useRef } from 'react'
import { ArrowRightLeft, CandlestickChart, Compass, Star } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { measureBar, playTabIcon, walkBar } from '../stage/tab-tricks'
import type { LucideIcon } from 'lucide-react'
import type { MobileTab } from '../mobile-focus-context'
import type { BarMeasure } from '../stage/tab-tricks'
import { AssistantMark } from '@/components/assistant-dock/assistant-mark'
import { haptic } from '@/lib/haptics'

export type MobileTabBarProps = {
  /** The lit tab, or null while an overlay that belongs to none is open. */
  active: MobileTab | null
  onChange: (tab: MobileTab) => void
  /** The tab you are already on was pressed again. */
  onAgain?: (tab: MobileTab) => void
}

const TABS: Array<{
  id: MobileTab
  icon: LucideIcon | null
  labelKey: string
}> = [
  { id: 'watchlist', icon: Star, labelKey: 'mobile.shell.tabs.watchlist' },
  { id: 'trade', icon: ArrowRightLeft, labelKey: 'mobile.shell.tabs.trade' },
  {
    id: 'chart',
    icon: CandlestickChart,
    labelKey: 'mobile.shell.tabs.chart',
  },
  { id: 'copilot', icon: null, labelKey: 'mobile.shell.tabs.copilot' },
  { id: 'discover', icon: Compass, labelKey: 'mobile.shell.tabs.discover' },
]

export const MobileTabBar = memo(function MobileTabBar({
  active,
  onChange,
  onAgain,
}: MobileTabBarProps) {
  const { t } = useTranslation()
  const navRef = useRef<HTMLElement | null>(null)
  const pillRef = useRef<HTMLDivElement | null>(null)
  const beforeRef = useRef<BarMeasure | null>(null)
  const litRef = useRef<MobileTab | null>(null)

  useLayoutEffect(() => {
    const nav = navRef.current
    const pill = pillRef.current
    if (!nav || !pill) return

    const place = () => {
      const tab = active ?? litRef.current
      const item = tab
        ? nav.querySelector<HTMLElement>(`.pl-tab[data-tab="${tab}"]`)
        : null
      if (!item) return
      pill.style.transform = `translateX(${item.offsetLeft}px)`
      pill.style.width = `${item.offsetWidth}px`
    }
    place()

    const before = beforeRef.current
    if (active && before && litRef.current && litRef.current !== active) {
      walkBar(nav, active, before)
    }
    if (active) litRef.current = active
    beforeRef.current = measureBar(nav)

    // A turned phone, another language, a font that arrived late.
    const observer = new ResizeObserver(() => {
      place()
      beforeRef.current = measureBar(nav)
    })
    for (const item of nav.querySelectorAll('.pl-tab')) observer.observe(item)
    return () => observer.disconnect()
  }, [active])

  const press = useCallback(
    (tab: MobileTab) => {
      const nav = navRef.current
      if (tab === active) {
        if (nav) playTabIcon(nav, tab)
        onAgain?.(tab)
        return
      }
      // Where everything is right now, also when the last move is not over.
      if (nav) beforeRef.current = measureBar(nav)
      haptic('selection')
      onChange(tab)
    },
    [active, onAgain, onChange],
  )

  return (
    <nav
      aria-label={t('mobile.shell.tabs.label')}
      className="pl-tabs"
      ref={navRef}
    >
      <div
        aria-hidden
        className="pl-tabs-pill"
        data-off={active === null ? '' : undefined}
        data-tab={active ?? undefined}
        ref={pillRef}
      />
      {TABS.map((tab) => {
        const on = tab.id === active
        const Icon = tab.icon
        const name = t(tab.labelKey)
        return (
          <button
            aria-current={on ? 'page' : undefined}
            aria-label={name}
            className="pl-tab"
            data-on={on ? '' : undefined}
            data-tab={tab.id}
            key={tab.id}
            onClick={() => press(tab.id)}
            type="button"
          >
            <span className="pl-tab-icon" data-tab-icon={tab.id}>
              {Icon ? (
                <Icon className="size-[22px]" strokeWidth={1.8} />
              ) : (
                <AssistantMark
                  className={on ? 'bg-ink' : undefined}
                  size={22}
                />
              )}
            </span>
            {on ? <TabName>{name}</TabName> : null}
          </button>
        )
      })}
    </nav>
  )
})

/** The name in letters that can arrive one by one. */
function TabName({ children }: { children: string }) {
  const { i18n } = useTranslation()
  const letters = useMemo(
    () =>
      [
        ...new Intl.Segmenter(i18n.language, {
          granularity: 'grapheme',
        }).segment(children),
      ].map((piece) => piece.segment),
    [children, i18n.language],
  )
  return (
    <span aria-hidden className="pl-tab-name">
      {letters.map((letter, i) => (
        <i key={i}>{letter}</i>
      ))}
    </span>
  )
}
