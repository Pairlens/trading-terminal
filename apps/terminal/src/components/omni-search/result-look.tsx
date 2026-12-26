// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What a result looks like: its colour, its face and its name.
 *
 * One table for both places a result is drawn, the row and the block beside
 * the list, because the row you are on IS part of that block.
 */
import {
  AppWindow,
  Bell,
  Bot,
  Cloud,
  CloudDownload,
  Coins,
  FileText,
  Gauge,
  Globe,
  House,
  Keyboard,
  Landmark,
  Layers,
  Lock,
  LogOut,
  MapPin,
  Maximize,
  Moon,
  Paintbrush,
  Palette,
  Plug,
  RefreshCw,
  Settings2,
  ShieldCheck,
  ShieldOff,
  Sparkles,
  SquareFunction,
  SquarePlus,
  Store,
  Sun,
  Telescope,
  Terminal,
  UserRound,
  Wallet,
  Waypoints,
  Workflow,
} from 'lucide-react'
import { useTheme } from 'next-themes'
import { cn } from '@pairlens/ui'
import type { LucideIcon } from 'lucide-react'
import type { InstrumentClass } from '@pairlens/shared/market-ref'

import type { AskResult, OmniSearchResult } from './omni-search-types'
import type { PairEntry } from '@/components/pair-picker/pair-picker-data'
import type { ThemePreviewColors } from '@/components/plugins/plugin-mark'
import { AssistantMark } from '@/components/assistant-dock/assistant-mark'
import {
  PairAvatar,
  PredictionAvatar,
} from '@/components/pair-picker/pair-avatar'
import { predictionQuestionOf } from '@/components/pair-picker/pair-picker-data'
import { PluginMark } from '@/components/plugins/plugin-mark'
import { getWorkspaceIcon } from '@/components/workspace/workspace-icons'
import { entryToInstrumentRef } from '@/lib/market-ref/entry'
import { getPaneIcon } from '@/lib/layout/pane-icons'

const PAGE_LOOK: Record<string, { icon: LucideIcon; color: string }> = {
  '/': { icon: House, color: 'var(--section-pairs)' },
  '/plugins': { icon: Plug, color: 'var(--section-plugins)' },
  '/accounts': { icon: Wallet, color: 'var(--section-accounts)' },
  '/workflows': { icon: Workflow, color: 'var(--section-workflows)' },
  '/research': { icon: Telescope, color: 'var(--section-research)' },
  '/bots': { icon: Bot, color: 'var(--section-bots)' },
  '/notifications': { icon: Bell, color: 'var(--section-notifications)' },
  '/indicators': { icon: SquareFunction, color: 'var(--section-indicators)' },
  '/workspace-store': { icon: Store, color: 'var(--section-workspace-store)' },
}

const ACTION_ICONS: Record<string, LucideIcon> = {
  AppWindow,
  CircleUser: UserRound,
  Cloud,
  CloudDownload,
  Coins,
  Gauge,
  Globe,
  Keyboard,
  Lock,
  LogOut,
  MapPin,
  Maximize,
  Moon,
  Paintbrush,
  Palette,
  Puzzle: Plug,
  RefreshCw,
  Settings2,
  ShieldCheck,
  ShieldOff,
  Sparkles,
  SquarePlus,
  Sun,
  Terminal,
  Waypoints,
}

const CLASS_COLOR: Record<InstrumentClass, string> = {
  spot: 'var(--asset-spot)',
  perp: 'var(--asset-perp)',
  dex: 'var(--asset-dex)',
  memecoin: 'var(--asset-memecoin)',
  stocks: 'var(--asset-stocks)',
  prediction: 'var(--asset-prediction)',
  nft: 'var(--cream)',
}

export type SearchResult = OmniSearchResult | AskResult

/** The solid colour of the current row and the block it opens into. */
export function resultColor(result: SearchResult): string {
  switch (result.type) {
    case 'pair':
      return CLASS_COLOR[entryToInstrumentRef(result.pair).cls]
    case 'page':
      return PAGE_LOOK[result.path]?.color ?? 'var(--cream)'
    case 'workspace':
      return 'var(--section-workspaces)'
    case 'workflow':
      return 'var(--section-workflows)'
    case 'notification':
      return 'var(--section-notifications)'
    case 'indicator':
      return 'var(--section-indicators)'
    case 'plugin':
      return 'var(--section-plugins)'
    case 'pane':
    case 'ask':
      return 'var(--field-iris)'
    case 'market':
    case 'action':
      return 'var(--cream)'
  }
}

export function resultIcon(result: SearchResult): LucideIcon {
  switch (result.type) {
    case 'page':
      return PAGE_LOOK[result.path]?.icon ?? FileText
    case 'workspace':
      return result.icon ? getWorkspaceIcon(result.icon) : Layers
    case 'workflow':
      return Workflow
    case 'notification':
      return Bell
    case 'indicator':
      return SquareFunction
    case 'pane':
      return getPaneIcon(result.icon)
    case 'action':
      return ACTION_ICONS[result.icon] ?? Globe
    case 'plugin':
      return Plug
    default:
      return Landmark
  }
}

/**
 * A pair in words: what it is called, and what is said beside that.
 *
 * A token is stored by its contract, so its name comes from the legs the row
 * was found with. A prediction has no ticker at all: it is an answer, and the
 * question it answers goes beside it.
 */
export function pairWords(pair: PairEntry): { name: string; aside: string } {
  if (pair.assetClass === 'prediction') {
    const question = predictionQuestionOf(pair)
    const name = pair.shortTitle || question
    const about = pair.eventTitle || question
    return { name, aside: about === name ? '' : about }
  }
  const name =
    pair.chain && pair.address ? `${pair.base}-${pair.quote}` : pair.symbol
  return { name, aside: pair.name === name ? '' : pair.name }
}

/** What the row and the block call it. */
export function resultName(result: SearchResult): string {
  switch (result.type) {
    case 'pair':
      return pairWords(result.pair).name
    case 'market':
    case 'pane':
    case 'action':
      return result.label
    case 'ask':
      return result.text
    default:
      return result.name
  }
}

export function resultKey(result: SearchResult): string {
  switch (result.type) {
    case 'pair':
      // The ROW's identity, not its ticker. Eight Solana mints can share
      // NTDA-USDC, and a symbol key made them one child eight times over.
      return `pair:${result.pair.id}`
    case 'market':
      return `market:${result.marketId}`
    case 'pane':
      return `pane:${result.paneType}`
    case 'indicator':
      return `indicator:${result.indicatorType}`
    case 'ask':
      return 'ask'
    default:
      return `${result.type}:${result.id}`
  }
}

/** Three stripes of a theme: its ground with two of its colours on it. */
function ThemeSwatch({
  colors,
  className,
}: {
  colors?: ThemePreviewColors
  className?: string
}) {
  const { resolvedTheme } = useTheme()
  const palette = colors
    ? resolvedTheme === 'dark'
      ? colors.dark
      : colors.light
    : ['var(--ink)', 'var(--field-gold)', 'var(--cream)']
  return (
    <span
      className={cn('flex items-center justify-center gap-0.5', className)}
      style={{ background: palette[0] }}
    >
      {[palette[2] ?? palette[1], palette[1]].map((color, i) => (
        <i
          key={i}
          className="h-[43%] w-[21%] rounded-[2px]"
          style={{ background: color }}
        />
      ))}
    </span>
  )
}

/** The picture of a result: 28px on the row, larger in the block. */
export function ResultFace({
  result,
  on,
  size = 'row',
}: {
  result: SearchResult
  /** On its own colour, where a tile of that colour would vanish. */
  on?: boolean
  size?: 'row' | 'pair' | 'hero'
}) {
  const box = {
    row: 'size-7 rounded-[8px] [&>svg]:size-[17px]',
    pair: 'size-[60px] rounded-[17px] [&>svg]:size-8',
    hero: 'size-[92px] rounded-[25px] [&>svg]:size-12',
  }[size]

  switch (result.type) {
    case 'pair': {
      const { pair } = result
      const text = size === 'row' ? 'text-[10px]' : 'text-lg'
      return pair.assetClass === 'prediction' ? (
        <PredictionAvatar
          title={pair.base}
          className={cn(box, 'bg-key text-foreground', text)}
        />
      ) : (
        <PairAvatar
          base={pair.base}
          assetClass={pair.assetClass}
          market={pair.chain}
          className={cn(box, 'rounded-full', text)}
        />
      )
    }
    case 'market':
      return result.iconUrl ? (
        <img
          src={result.iconUrl}
          alt=""
          className={cn(box, 'shrink-0 object-cover')}
        />
      ) : (
        <Tile className={cn(box, 'bg-key text-foreground')} icon={Landmark} />
      )
    case 'plugin':
      return (
        <PluginMark
          id={result.id}
          themeColors={result.themeColors}
          className={box}
        />
      )
    case 'ask':
      return (
        <span
          className={cn(
            box,
            'flex shrink-0 items-center justify-center bg-ink text-field-iris',
          )}
        >
          <AssistantMark size={size === 'row' ? 15 : 44} />
        </span>
      )
    case 'action':
      if (result.theme) {
        return (
          <ThemeSwatch
            colors={result.theme.colors}
            className={cn(box, 'shrink-0')}
          />
        )
      }
  }

  const quiet = result.type === 'action'
  return (
    <Tile
      icon={resultIcon(result)}
      className={cn(
        box,
        on
          ? 'bg-ink text-cream'
          : quiet
            ? 'bg-key text-foreground'
            : 'text-ink',
      )}
      color={on || quiet ? undefined : resultColor(result)}
    />
  )
}

function Tile({
  icon: Icon,
  className,
  color,
}: {
  icon: LucideIcon
  className?: string
  color?: string
}) {
  return (
    <span
      className={cn('flex shrink-0 items-center justify-center', className)}
      style={color ? { background: color } : undefined}
    >
      <Icon strokeWidth={2.1} />
    </span>
  )
}
