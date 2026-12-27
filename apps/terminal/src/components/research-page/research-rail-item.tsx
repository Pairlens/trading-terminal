// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The telescope in the rail. While a report is written a line runs round it,
 * and when there is something to read it says so beside itself, for a while. A
 * dot stays until somebody has looked.
 */
import { useNavigate } from '@tanstack/react-router'
import { AnimatePresence, motion } from 'motion/react'
import { Telescope } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { RailButton } from '@/components/chrome/rail-button'
import { useNow } from '@/components/research-page/kit'
import { newsWords } from '@/components/research-page/news-words'
import { progressOf, useResearchLive } from '@/lib/research/live'
import { researchNews } from '@/lib/research/news'
import { useAssistantStore } from '@/stores/assistant-store'
import { useResearchQuestionStore } from '@/stores/research-question-store'
import { useResearchStore } from '@/stores/research-store'

const SAYS_FOR_MS = 20_000

/** How far the one nearest its end is. Nothing while nothing is written. */
function Ring() {
  const live = useResearchLive((state) => state.live)
  const items = useResearchStore((state) => state.items)
  const now = useNow(1000)
  const working = items
    .filter(({ status, id }) => status === 'working' && id in live)
    .map(({ id }) => progressOf(live[id], now))
  if (working.length === 0) return null
  const done = Math.max(...working) * 100
  return (
    <svg
      viewBox="0 0 36 36"
      aria-hidden
      className="pointer-events-none absolute inset-0 size-9!"
      fill="none"
      strokeWidth={2.5}
    >
      <rect
        x={1.25}
        y={1.25}
        width={33.5}
        height={33.5}
        rx={9.5}
        stroke="var(--raised)"
      />
      <rect
        x={1.25}
        y={1.25}
        width={33.5}
        height={33.5}
        rx={9.5}
        pathLength={100}
        stroke="var(--section-research)"
        strokeLinecap="round"
        strokeDasharray={`${done} 100`}
        className="transition-[stroke-dasharray] duration-1000 ease-linear motion-reduce:transition-none"
      />
    </svg>
  )
}

export function ResearchRailItem({
  active,
  shortcut,
}: {
  active: boolean
  shortcut: string
}) {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const items = useResearchStore((state) => state.items)
  const chatOpen = useAssistantStore((state) => state.isOpen)
  const news = useMemo(() => researchNews(items), [items])
  const newest = news.at(0)
  const saying = newest ? `${newest.entry.id}:${newest.kind}` : null

  // It says it once and goes. What stays is the dot.
  const [said, setSaid] = useState<string | null>(null)
  const [held, setHeld] = useState(false)
  useEffect(() => {
    if (!saying || saying === said || held || active) return
    const timer = setTimeout(() => setSaid(saying), SAYS_FOR_MS)
    return () => clearTimeout(timer)
  }, [saying, said, held, active])

  const words = newest && newsWords(t, newest, i18n.language)
  const speaks = Boolean(words) && saying !== said && !active && !chatOpen
  const open = (report?: string) => {
    setSaid(saying)
    // Pressed from inside Research it leads to the list, whatever was open.
    if (active && !report) useResearchQuestionStore.getState().clear()
    void navigate({ to: '/research', search: report ? { report } : {} })
  }

  return (
    <div
      className="relative"
      onPointerEnter={() => setHeld(true)}
      onPointerLeave={() => setHeld(false)}
    >
      <RailButton
        label={
          words
            ? `${t('nav.research')}. ${words.small}: ${words.title}`
            : t('nav.research')
        }
        icon={Telescope}
        section="research"
        active={active}
        shortcut={shortcut}
        onClick={() => open()}
        badge={
          <>
            {active ? null : <Ring />}
            {news.length > 0 && !active ? (
              <span
                aria-hidden
                className="absolute top-0.5 right-0.5 size-2.5 rounded-full bg-(--section-research) ring-2 ring-background"
              />
            ) : null}
          </>
        }
      />
      <AnimatePresence>
        {speaks && words && newest ? (
          <motion.div
            role="status"
            initial={{ opacity: 0, x: -6, scale: 0.96 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={{ opacity: 0, x: -6, scale: 0.96 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
            className="absolute top-1/2 left-11 z-50 flex w-max origin-left -translate-y-1/2 items-center gap-3 rounded-[17px_17px_17px_5px] bg-(--section-research) py-2 pr-2 pl-3.5 text-ink shadow-lg"
          >
            <span className="grid max-w-[44ch] min-w-0 whitespace-nowrap">
              <span className="truncate text-[12px] leading-[1.35] font-medium">
                {words.small}
              </span>
              <span className="truncate font-display text-[16px] leading-[1.3] font-semibold tracking-[-0.03em]">
                {words.title}
              </span>
            </span>
            <button
              type="button"
              className="h-9 shrink-0 cursor-pointer rounded-[11px] bg-ink px-3.5 text-[13px] font-semibold whitespace-nowrap text-cream outline-hidden focus-visible:ring-2 focus-visible:ring-ink"
              onClick={() => open(newest.entry.id)}
            >
              {words.open}
            </button>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  )
}
