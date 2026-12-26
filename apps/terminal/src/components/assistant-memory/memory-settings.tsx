// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** "What it remembers", in Settings, Assistant, under the two notes. */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { useMemoryLines } from './memory-lines'
import { MemoryOff, MemorySwitch } from './memory-list'
import type { OpenLine } from './memory-lines'
import { useAssistantMemoryStore } from '@/stores/assistant-memory-store'

export function MemorySettings() {
  const { t } = useTranslation()
  const [open, setOpen] = useState<OpenLine>(null)
  const lines = useMemoryLines(open, setOpen)
  const on = useAssistantMemoryStore((state) => state.memory.on)
  const ideas = lines.rows('idea')
  const rules = lines.rows('rule')
  const answers = lines.rows('answer')

  return (
    <section className="memory memory-settings" data-off={on ? undefined : ''}>
      <header className="flex items-center gap-5">
        <div className="min-w-0 flex-1">
          <h3 className="font-display text-[21px] leading-[1.1] font-semibold tracking-[-0.04em]">
            {t('assistantMemory.settings.title')}
          </h3>
          <p className="mt-[5px] max-w-[680px] text-sm leading-[1.4] text-pretty text-muted-foreground">
            {t('assistantMemory.settings.description')}
          </p>
        </div>
        <MemorySwitch />
      </header>

      <div className="mt-3">
        {on ? null : <MemoryOff count={lines.count} />}
        {lines.goneAll}
      </div>
      <div className="memory-lines" inert={!on}>
        {ideas.length > 0 ? (
          <section>
            <h4>{t('assistantMemory.list.ideas')}</h4>
            <ul className="memory-ideas">{ideas}</ul>
          </section>
        ) : null}
        <div className="memory-pair">
          {rules.length > 0 ? (
            <section>
              <h4>{t('assistantMemory.list.rules')}</h4>
              <ul>{rules}</ul>
            </section>
          ) : null}
          {answers.length > 0 ? (
            <section>
              <h4>{t('assistantMemory.list.answers')}</h4>
              <ul>{answers}</ul>
            </section>
          ) : null}
        </div>
      </div>
      {on ? <div className="mt-2">{lines.add}</div> : null}
    </section>
  )
}
