// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What an answer took from the user's own AI account: one small figure under
 * it, the money where somebody says what it was and the tokens otherwise. A
 * tap opens the count behind it.
 */
import { Fragment, useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'

import type { AnswerUsage } from '@/lib/ai/answer-usage'
import { openChatGptUsage } from '@/components/ai/use-chatgpt'
import { dollars, shortCount } from '@/lib/ai/answer-usage'
import { AI_PROVIDER_INFO, CHATGPT_PLUGIN_ID } from '@/lib/ai/provider-catalog'

/** The figure itself, for the row under an answer. */
export function useUsageFigure(usage: AnswerUsage | null): string | null {
  const { t, i18n } = useTranslation()
  if (!usage) return null
  if (usage.usd === null) {
    return t('copilot.usage.tokens', {
      tokens: shortCount(usage.read + usage.written, i18n.language),
    })
  }
  const cost = dollars(usage.usd, i18n.language)
  return usage.estimated ? t('copilot.usage.about', { cost }) : cost
}

export function AnswerUsageDetails({
  usage,
  provider,
  searched,
}: {
  usage: AnswerUsage
  /** Plugin id of who answered. */
  provider: string
  /** It looked something up on the web, which is a bill of its own. */
  searched: boolean
}) {
  const { t, i18n } = useTranslation()
  // Under the newest answer it opens below the end of the thread.
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    box.current?.scrollIntoView({ block: 'nearest' })
  }, [])
  const count = (value: number) => value.toLocaleString(i18n.language)
  const rows: Array<[string, string]> = [
    [t('copilot.usage.read'), count(usage.read)],
    ...(usage.cached > 0
      ? [[t('copilot.usage.cached'), count(usage.cached)] as [string, string]]
      : []),
    [t('copilot.usage.written'), count(usage.written)],
    [t('copilot.usage.requests'), count(usage.requests)],
  ]

  const onPlan = provider === CHATGPT_PLUGIN_ID
  const brand = AI_PROVIDER_INFO[provider]?.brand
  const notes: Array<string> = []
  if (onPlan) notes.push(t('copilot.usage.plan'))
  else if (usage.usd !== null && brand)
    notes.push(
      usage.estimated
        ? t('copilot.usage.listPrice', { provider: brand })
        : t('copilot.usage.billed', { provider: brand }),
    )
  if (searched && !onPlan && usage.usd !== null)
    notes.push(t('copilot.usage.searches'))

  return (
    <div className="px-1.5 text-[13px] leading-[1.4] text-quiet" ref={box}>
      <dl className="grid w-fit grid-cols-[auto_auto] gap-x-5 gap-y-0.5">
        {rows.map(([label, value]) => (
          <Fragment key={label}>
            <dt>{label}</dt>
            <dd className="text-right text-foreground tabular-nums">{value}</dd>
          </Fragment>
        ))}
      </dl>
      {notes.length > 0 ? (
        <p className="mt-1.5 text-pretty">{notes.join(' ')}</p>
      ) : null}
      {onPlan ? (
        <button
          className="mt-1 cursor-pointer font-semibold text-foreground underline underline-offset-2"
          onClick={openChatGptUsage}
          type="button"
        >
          {t('aiConnect.chatgpt.manageUsage')}
        </button>
      ) : null}
    </div>
  )
}
