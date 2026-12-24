// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** The title of a page of the tour, as big as its place allows, and the line under it. */
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'

import { STEPS } from './spotlight-steps'
import type { TitleRoom, TourStepId } from './spotlight-steps'
import type { CSSProperties, ReactNode } from 'react'

import { fitTitle } from '@/lib/fit-title'

/** Scripts whose lines cannot stand as close as Latin letters do. */
const TALL = /^(ja|ko|zh|th|vi)/
/** `fitTitle` counts from averages, so it gets a little less than there is. */
const MARGIN = 0.96

/** One line of a scene, no bigger than its place on the desktop and phone. */
export function lineToFit(
  text: string,
  big: { size: number; width: number },
  small: { size: number; width: number },
): CSSProperties {
  const fit = ({ size, width }: { size: number; width: number }) =>
    fitTitle(text, { size, width: width * MARGIN, height: size, leading: 1 })
  return { '--big': fit(big), '--small': fit(small) } as CSSProperties
}

export function TourTitle({ id }: { id: TourStepId }) {
  const { t, i18n } = useTranslation()
  const text = t(`onboarding.${id}.title`)
  const tall = TALL.test(i18n.language)
  // Thai stacks its vowels and tones over and under the letters.
  const leading = i18n.language === 'th' ? 1.22 : tall ? 1.06 : 0.88
  const style = useMemo(() => {
    const step = STEPS.find((one) => one.id === id) ?? STEPS[0]
    const fit = ({ size, width, height }: TitleRoom) =>
      fitTitle(text, {
        size,
        width: width * MARGIN,
        height,
        leading,
      })
    return {
      '--big': fit(step.title),
      '--small': fit(step.phoneTitle),
      lineHeight: leading,
    } as CSSProperties
  }, [id, leading, text])
  return (
    <h1
      key={text}
      className="tour-title"
      data-tall={tall ? '' : undefined}
      style={style}
    >
      {text}
    </h1>
  )
}

export function TourWords({
  id,
  sub,
  className,
  children,
}: {
  id: TourStepId
  /** Instead of the page's own line. */
  sub?: ReactNode
  className?: string
  children?: ReactNode
}) {
  const { t } = useTranslation()
  return (
    <div className={cn('tour-words', className)} data-leaves="">
      <TourTitle id={id} />
      <p>{sub ?? t(`onboarding.${id}.sub`)}</p>
      {children}
    </div>
  )
}
