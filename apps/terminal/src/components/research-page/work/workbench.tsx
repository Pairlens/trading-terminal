// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Everything it has in front of it while it looks: the pages, the charts, and
 * what it wrote down so far. When it starts to write, this makes room.
 */
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { motion, useReducedMotion } from 'motion/react'
import { Check, Globe, PenLine, Radio } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'

import type { ResearchAsk } from '@/lib/research/ask'
import type { ResearchLive } from '@/lib/research/live'
import { dateText } from '@/lib/format-time'
import { readsPricesOnly } from '@/lib/research/ask'
import { Sketch } from '@/components/research-page/work/ghost'
import { OwnLine, SmallLines } from '@/components/research-page/work/lines'
import { Notes } from '@/components/research-page/work/notes'
import { ReadingDesk } from '@/components/research-page/work/reading-desk'
import { figureText } from '@/components/research-page/work/words'

const FOLDS_MS = 900

/** Closes from the bottom up, and is gone when it is closed. */
export function Folding({
  open,
  children,
}: {
  open: boolean
  children: ReactNode
}) {
  const [there, setThere] = useState(open)
  useEffect(() => {
    if (open) {
      setThere(true)
      return
    }
    const timer = setTimeout(() => setThere(false), FOLDS_MS)
    return () => clearTimeout(timer)
  }, [open])
  return there ? (
    <div className="rs-fold" data-open={open || undefined} inert={!open}>
      <div>{children}</div>
    </div>
  ) : null
}

function Steps({ live, web }: { live: ResearchLive; web: boolean }) {
  const { t } = useTranslation()
  const still = useReducedMotion()
  // Both are read at once. The first to be done lets go of the block.
  const at =
    live.step === 'writing'
      ? 2
      : live.step === 'following' || (live.figures.length > 0 && web)
        ? 1
        : 0
  const steps: Array<[number, LucideIcon, string]> = [
    [0, Radio, t('researchPage.work.terminal')],
    ...(web
      ? [[1, Globe, t('researchPage.work.web')] as [number, LucideIcon, string]]
      : []),
    [2, PenLine, t('researchPage.work.write')],
  ]
  return (
    <ol className="rs-steps">
      {steps.map(([step, Icon, name]) => {
        const Mark = step < at ? Check : Icon
        return (
          <li
            key={step}
            data-state={step < at ? 'done' : step === at ? 'on' : 'next'}
            aria-current={step === at ? 'step' : undefined}
          >
            {step === at ? (
              <motion.i
                layoutId="research-step"
                layoutDependency={at}
                aria-hidden
                transition={
                  still
                    ? { duration: 0 }
                    : { type: 'spring', duration: 0.5, bounce: 0.18 }
                }
              />
            ) : null}
            <Mark size={16} strokeWidth={2.2} aria-hidden />
            <span>{name}</span>
          </li>
        )
      })}
    </ol>
  )
}

function Figures({ live: { figures } }: { live: ResearchLive }) {
  const { t, i18n } = useTranslation()
  if (figures.length === 0) return null
  return (
    <ul className="rs-figures">
      {figures.map((figure) => {
        const { label, value, note } = figureText(t, figure, i18n.language)
        return (
          <li key={figure.kind} className="rs-figure">
            <small>{label}</small>
            <b>{value}</b>
            {note ? <p>{note}</p> : null}
          </li>
        )
      })}
    </ul>
  )
}

/** Its own chart with the figures under it, or the figures alone. */
function Measured({ live, ask }: { live: ResearchLive; ask: ResearchAsk }) {
  const { t, i18n } = useTranslation()
  const { about } = ask
  const own = live.lines.find((line) => line.own && line.points.length > 1)
  if (own)
    return (
      <section className="rs-col rs-measured">
        <h2>
          {own.name}
          <small>
            {t('researchPage.work.since', {
              day: dateText(own.points[0][0], i18n.language),
            })}
          </small>
        </h2>
        <OwnLine line={own} about={about.kind === 'one' ? about.ref : null} />
        <Figures live={live} />
      </section>
    )
  if (live.figures.length > 0) return <Figures live={live} />
  // It is on its way, so its place is kept.
  return about.kind === 'one' && live.step === 'reading' ? (
    <section className="rs-col rs-measured rs-ghost" aria-hidden>
      <Sketch kind="chart" />
    </section>
  ) : null
}

export function Workbench({
  live,
  ask,
}: {
  live: ResearchLive
  ask: ResearchAsk
}) {
  const { t } = useTranslation()
  const web = !readsPricesOnly(ask)
  const others = live.lines.filter(({ own }) => !own)
  return (
    <div className="rs-bench">
      <Steps live={live} web={web} />
      {web ? <ReadingDesk live={live} /> : null}
      <Measured live={live} ask={ask} />
      <Notes live={live} />
      {others.length > 0 ? (
        <section className="rs-col">
          <h2>
            {t('researchPage.work.charts')}
            <small>{others.length}</small>
          </h2>
          <SmallLines lines={others} />
        </section>
      ) : null}
    </div>
  )
}
