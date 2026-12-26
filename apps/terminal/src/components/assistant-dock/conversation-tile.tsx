// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The square in front of an earlier conversation: what it was about.
 *
 * A coin for a market, the page's own colour for something the assistant
 * built there. Two states take the tile over: the bubble with its dots while
 * an answer is under way, and a question mark on cream when it waits for you.
 */
import {
  Bell,
  Bot,
  Layers,
  MessageSquare,
  Plug,
  Shapes,
  SquareFunction,
  Store,
  Telescope,
  Wallet,
  Workflow,
} from 'lucide-react'
import { cn } from '@pairlens/ui'

import { AssistantMark } from './assistant-mark'
import type { LucideIcon } from 'lucide-react'
import type { ConversationTopic } from '@/lib/assistant-core/conversation-digest'
import type { ColouredSection } from '@/components/chrome/rail-chrome'
import { sectionFill } from '@/components/chrome/rail-chrome'
import { PairAvatar } from '@/components/pair-picker/pair-avatar'

const SECTION_ICONS: Record<ColouredSection, LucideIcon> = {
  pairs: Shapes,
  research: Telescope,
  notifications: Bell,
  workflows: Workflow,
  indicators: SquareFunction,
  bots: Bot,
  accounts: Wallet,
  plugins: Plug,
  workspaces: Layers,
  'workspace-store': Store,
}

const TILE =
  'flex size-[30px] shrink-0 items-center justify-center rounded-[9px]'

export function ConversationTile({
  topic,
  state,
  onIris = false,
}: {
  topic: ConversationTopic
  state: 'answering' | 'waiting' | null
  /** The row under it is iris already, so the bubble turns to ink. */
  onIris?: boolean
}) {
  if (state === 'answering')
    return (
      <AssistantMark
        size={30}
        busy
        className={onIris ? 'bg-ink text-field-iris' : undefined}
      />
    )
  if (state === 'waiting')
    return (
      <span
        aria-hidden
        className={cn(
          TILE,
          'bg-solid font-display text-lg font-bold text-solid-foreground',
        )}
      >
        ?
      </span>
    )
  if (topic.kind === 'pair')
    return (
      <PairAvatar
        base={topic.pair.split(/[-/]/)[0] ?? topic.pair}
        market={topic.market}
        size="sm"
        className="size-[30px] text-[10px]"
      />
    )
  const Icon =
    topic.kind === 'section' ? SECTION_ICONS[topic.section] : MessageSquare
  return (
    <span
      aria-hidden
      className={cn(
        TILE,
        topic.kind === 'section'
          ? sectionFill(topic.section)
          : onIris
            ? 'bg-ink/12'
            : 'bg-key text-foreground',
      )}
    >
      <Icon className="size-[17px]" strokeWidth={2.1} />
    </span>
  )
}
