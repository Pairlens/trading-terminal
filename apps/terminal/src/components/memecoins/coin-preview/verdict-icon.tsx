// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { CircleHelp, Shield, ShieldAlert } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

import type { VerdictTone } from '@/lib/memecoins/verdict'

const TONE_ICON: Readonly<Record<VerdictTone, LucideIcon>> = {
  bad: ShieldAlert,
  one: ShieldAlert,
  none: Shield,
  unknown: CircleHelp,
}

/**
 * The mark of a verdict, wherever a coin is named. There is no tick among
 * them: nothing we can check says that a coin is safe.
 */
export function VerdictIcon({
  className,
  strokeWidth = 2.25,
  tone,
}: {
  className?: string
  strokeWidth?: number
  tone: VerdictTone
}) {
  const Icon = TONE_ICON[tone]
  return <Icon aria-hidden className={className} strokeWidth={strokeWidth} />
}
