// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useTranslation } from 'react-i18next'
import {
  Activity,
  Crosshair,
  Scale,
  ShieldX,
  Target,
  TrendingDown,
  TrendingUp,
} from 'lucide-react'

import { Badge } from '@pairlens/ui/components/ui/badge'

import { ResearchHeading } from '../research-heading'
import { ResearchMarkdown } from '../research-markdown'
import {
  TRADE_SETUP_KEYS,
  parseTradeSetup,
  stripKeyLines,
} from '../parse-research-details'
import type { LucideIcon } from 'lucide-react'
import type { ResearchSection } from '../parse-research-sections'

type SourceInfo = { url: string; title: string }

type Bias = 'long' | 'short' | 'flat'

const BIAS_CONFIG: Record<
  Bias,
  { icon: typeof TrendingUp; className: string }
> = {
  long: { icon: TrendingUp, className: 'bg-up-wash text-up' },
  short: { icon: TrendingDown, className: 'bg-down-wash text-down' },
  flat: { icon: Activity, className: 'bg-raised text-foreground' },
}

const BIAS_LABELS: Record<Bias, string> = {
  long: 'botsPage.sideLong',
  short: 'botsPage.sideShort',
  flat: 'botsPage.flat',
}

function LevelRow({
  icon: Icon,
  label,
  value,
  accent,
}: {
  icon: LucideIcon
  label: string
  value: string
  accent: string
}) {
  return (
    <div className="flex items-baseline justify-between gap-3 px-3 py-2">
      <span
        className={`flex shrink-0 items-center gap-1.5 text-[11px] font-semibold ${accent}`}
      >
        <Icon className="size-3 translate-y-0.5" />
        {label}
      </span>
      <span className="text-right font-mono text-xs tabular-nums text-foreground">
        {value}
      </span>
    </div>
  )
}

export function TradeSetupSection({
  section,
  sources,
}: {
  section: ResearchSection
  sources: Array<SourceInfo>
}) {
  const { t } = useTranslation()
  const setup = parseTradeSetup(section.body)
  const config = setup.bias ? BIAS_CONFIG[setup.bias] : null
  const BiasIcon = config?.icon

  // Card only when the structured lines actually parsed — otherwise the
  // whole body renders as prose (model drifted from the format).
  const levelCount = [setup.entry, setup.invalidation, setup.targets].filter(
    Boolean,
  ).length
  const hasCard = levelCount >= 2
  const prose = hasCard
    ? stripKeyLines(section.body, TRADE_SETUP_KEYS)
    : section.body

  return (
    <div>
      <ResearchHeading
        section={section}
        icon={Target}
        after={
          setup.bias && config && BiasIcon ? (
            <Badge className={config.className}>
              <BiasIcon className="size-3" />
              {t(BIAS_LABELS[setup.bias])}
            </Badge>
          ) : null
        }
      />

      {hasCard && (
        <div className="mb-3 divide-y divide-(--pane-rule) rounded-chip bg-well">
          {setup.entry && (
            <LevelRow
              icon={Crosshair}
              label={t('research.setup.entry')}
              value={setup.entry}
              accent="text-foreground"
            />
          )}
          {setup.invalidation && (
            <LevelRow
              icon={ShieldX}
              label={t('research.setup.invalidation')}
              value={setup.invalidation}
              accent="text-down"
            />
          )}
          {setup.targets && (
            <LevelRow
              icon={Target}
              label={t('research.setup.targets')}
              value={setup.targets}
              accent="text-up"
            />
          )}
          {setup.riskReward && (
            <LevelRow
              icon={Scale}
              label={t('research.setup.riskReward')}
              value={setup.riskReward}
              accent="text-muted-foreground"
            />
          )}
        </div>
      )}

      {prose.length > 0 && <ResearchMarkdown text={prose} sources={sources} />}
    </div>
  )
}
