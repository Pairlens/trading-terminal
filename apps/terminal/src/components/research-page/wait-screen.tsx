// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** A report that stands still: it waits for an AI, or the AI left halfway. */
import { useTranslation } from 'react-i18next'

import type { ResearchEntry } from '@/stores/research-store'
import { useAiChoice } from '@/components/ai/use-ai-choice'
import { RESEARCH_AI } from '@/lib/research/desk'
import { keptMaterial } from '@/stores/research-store'
import { useAiWords } from '@/components/research-page/ai-word'
import { WorkMeta } from '@/components/research-page/hero'
import { connectAi, useStart } from '@/components/research-page/use-start'
import { askTitle, failureText } from '@/components/research-page/words'

function Waits({
  entry,
  onOpen,
}: {
  entry: ResearchEntry
  onOpen: (id: string) => void
}) {
  const { t } = useTranslation()
  const { goOn } = useStart(onOpen)
  const words = useAiWords(useAiChoice(RESEARCH_AI))
  const { status, failure, id } = entry
  const nothing = failure?.kind === 'nothing'
  const pages = keptMaterial(id)?.pages.length ?? 0
  return (
    <section className="rs-band">
      <div className="min-w-0">
        <h2>
          {status === 'waiting'
            ? t('researchPage.noAi.title')
            : failureText(t, entry)}
        </h2>
        <p>
          {status === 'waiting'
            ? t('researchPage.noAi.kept')
            : nothing
              ? t('researchPage.failed.nothingNote')
              : pages > 0
                ? t('researchPage.failed.kept', { count: pages })
                : t('researchPage.failed.keptNone')}
        </p>
        {failure?.reason ? (
          <p className="text-[13px]! opacity-75">{failure.reason}</p>
        ) : null}
        <p className="text-[13.5px]!">
          {words
            ? t('researchPage.failed.with', { ai: words })
            : t('researchPage.noAi.own')}
        </p>
      </div>
      <div className="grid gap-2">
        <button
          type="button"
          className="rs-button"
          data-solid=""
          onClick={() => (words ? goOn(id) : connectAi())}
        >
          {words
            ? t(
                nothing
                  ? 'researchPage.failed.again'
                  : 'researchPage.home.goOn',
              )
            : t('researchPage.noAi.connect')}
        </button>
        {words && status === 'failed' ? (
          <button
            type="button"
            className="rs-button bg-transparent! text-inherit! shadow-[inset_0_0_0_1.5px_currentColor]"
            onClick={connectAi}
          >
            {t('researchPage.noAi.which')}
          </button>
        ) : null}
      </div>
    </section>
  )
}

export function WaitScreen({
  entry,
  onOpen,
}: {
  entry: ResearchEntry
  onOpen: (id: string) => void
}) {
  const { t, i18n } = useTranslation()
  return (
    <div className="rs-page">
      <div className="rs-report">
        <div className="rs-main">
          <header className="rs-hero">
            <span className="rs-bubble">
              {askTitle(t, entry.ask, i18n.language)}
            </span>
            <WorkMeta entry={entry} />
          </header>
          <Waits entry={entry} onOpen={onOpen} />
        </div>
      </div>
    </div>
  )
}
