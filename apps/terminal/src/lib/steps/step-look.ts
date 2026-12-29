// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * How a step looks wherever it turns up: its icon and what its colour means.
 *
 * The palette, the canvas, a template's card and the list of changes all ask
 * here, so a take profit is the same green tile in all four.
 *
 * - `start` is what sets the rest going, in the colour of its page.
 * - `gain` and `loss` are the two exits that move money, so they are the only
 *   two that get green and red.
 * - `decide` waits, splits or checks something.
 * - `do` is everything that simply happens.
 */
import {
  ArrowUpDown,
  Bell,
  CandlestickChart,
  Check,
  Clock,
  GitBranch,
  Globe,
  Monitor,
  PencilLine,
  Percent,
  Play,
  Puzzle,
  Send,
  Shield,
  Split,
  SquareFunction,
  Timer,
  TrendingUp,
  TrendingUpDown,
  Zap,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

import { getNotificationStepIcon } from '@/lib/notifications/notification-icons'
import { getWorkflowStepIcon } from '@/lib/workflows/workflow-icons'

export type StepTone = 'start' | 'gain' | 'loss' | 'decide' | 'do'

export type StepLook = { icon: LucideIcon; tone: StepTone }

/** The steps that ship with the app, across both engines. */
const LOOKS: Partial<Record<string, StepLook>> = {
  // What starts a workflow or an alert
  trigger: { icon: Play, tone: 'start' },
  'price-alert': { icon: TrendingUp, tone: 'start' },
  'line-touch': { icon: PencilLine, tone: 'start' },
  'percent-move': { icon: TrendingUpDown, tone: 'start' },
  'order-executed': { icon: Check, tone: 'start' },
  'signal-generated': { icon: Zap, tone: 'start' },
  'indicator-alert': { icon: SquareFunction, tone: 'start' },
  'candle-close': { icon: CandlestickChart, tone: 'start' },
  // Exits
  'take-profit': { icon: TrendingUp, tone: 'gain' },
  'stop-loss': { icon: Shield, tone: 'loss' },
  // Decisions
  condition: { icon: GitBranch, tone: 'decide' },
  split: { icon: Split, tone: 'decide' },
  wait: { icon: Timer, tone: 'decide' },
  'price-condition': { icon: ArrowUpDown, tone: 'decide' },
  'percent-change': { icon: Percent, tone: 'decide' },
  'time-window': { icon: Clock, tone: 'decide' },
  // Orders and messages
  'market-order': { icon: Zap, tone: 'do' },
  'limit-order': { icon: Clock, tone: 'do' },
  'local-toast': { icon: Bell, tone: 'do' },
  'os-notification': { icon: Monitor, tone: 'do' },
  webhook: { icon: Globe, tone: 'do' },
  telegram: { icon: Send, tone: 'do' },
}

const CATEGORY_TONE: Partial<Record<string, StepTone>> = {
  entry: 'start',
  event: 'start',
  logic: 'decide',
  condition: 'decide',
}

/**
 * The look of a step type. A plugin's own step brings an icon name and a
 * category, and gets the tone its category has.
 */
export function stepLook(
  type: string,
  definition?: { icon?: string; category?: string },
): StepLook {
  return (
    LOOKS[type] ?? {
      icon:
        getWorkflowStepIcon(definition?.icon) ??
        getNotificationStepIcon(definition?.icon) ??
        Puzzle,
      tone: CATEGORY_TONE[definition?.category ?? ''] ?? 'do',
    }
  )
}

export type StepCount = { type: string; count: number }

/** Steps in the order they run, each kind once, with how many there are. */
export function countKinds(types: Iterable<string>): Array<StepCount> {
  const counts = new Map<string, number>()
  for (const type of types) counts.set(type, (counts.get(type) ?? 0) + 1)
  return [...counts].map(([type, count]) => ({ type, count }))
}
