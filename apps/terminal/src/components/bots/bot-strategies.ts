// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Everything a bot can be made from, and everything it can't with the reason:
 * the user's own strategies, the ready-made ones they have not taken yet, and
 * the scripts that only draw.
 */
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import { botTemplates } from './bot-templates'
import type { CustomIndicatorMeta } from '@pairlens/shared/plugin-types'
import type { BotTemplate } from './bot-templates'
import type { RehearsalStrategy } from './use-bot-rehearsal'
import { useIndicatorScriptsStore } from '@/stores/indicator-scripts-store'
import { inputLabel } from '@/lib/indicators/input-label'

export type StrategyChoice = RehearsalStrategy & {
  name: string
  hint: string
  /** Known for the user's own; a ready-made one is described when it runs. */
  meta: CustomIndicatorMeta | null
  /** Set while it is ready-made and not one of the user's scripts yet. */
  template: BotTemplate | null
}

/** A strategy in one line: the inputs it ships with. */
function inputsLine(meta: CustomIndicatorMeta, shorts: string): string {
  const parts = meta.inputs
    .slice(0, 4)
    .map((input) => `${inputLabel(input)} ${String(input.default)}`)
  if (meta.strategy?.allowShort) parts.push(shorts)
  return parts.join(', ')
}

export function useStrategyChoices(): {
  mine: Array<StrategyChoice>
  ready: Array<StrategyChoice>
  /** Scripts that cannot run as a bot, and why not. */
  cannot: Array<{ id: string; name: string; reason: string }>
} {
  const { t } = useTranslation()
  const scripts = useIndicatorScriptsStore((s) => s.scripts)

  return useMemo(() => {
    const mine: Array<StrategyChoice> = []
    const cannot: Array<{ id: string; name: string; reason: string }> = []
    for (const script of scripts) {
      if (script.meta?.strategy) {
        mine.push({
          id: script.id,
          name: script.name,
          hint: inputsLine(script.meta, t('botsPage.allowsShort')),
          revision: script.updatedAt,
          source: script.source,
          modules: script.modules ?? [],
          meta: script.meta,
          template: null,
        })
      } else {
        cannot.push({
          id: script.id,
          name: script.name,
          reason: script.meta
            ? t('botsPage.reasonIndicator')
            : t('botsPage.reasonNotRun'),
        })
      }
    }
    // One the user already took is in their own list. Offering the same code
    // twice would read as two different things.
    const taken = new Set(mine.map((choice) => choice.name))
    const ready = botTemplates(t)
      .filter((template) => !taken.has(template.example.name))
      .map((template) => ({
        id: `ready:${template.id}`,
        name: template.title,
        hint: template.description,
        revision: 0,
        source: template.example.source,
        modules: template.example.modules ?? [],
        meta: null,
        template,
      }))
    return { mine, ready, cannot }
  }, [scripts, t])
}
