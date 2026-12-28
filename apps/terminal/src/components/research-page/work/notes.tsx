// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** What it found so far, one thing after the other, while it goes on looking. */
import { memo } from 'react'
import { useTranslation } from 'react-i18next'

import type { ResearchLive } from '@/lib/research/live'
import type { ResearchNote } from '@/lib/research/look-further'
import type { ResearchSource } from '@/lib/research/web'
import { TERMINAL } from '@/lib/research/build-report'
import { Cites } from '@/components/research-page/kit'
import { Typed } from '@/components/research-page/work/typed'

const Note = memo(function Note({
  note: { text, from = TERMINAL },
  sources,
}: {
  note: ResearchNote
  sources: ReadonlyArray<ResearchSource>
}) {
  return (
    <li>
      <p>
        <Typed text={text} live />
      </p>
      <Cites cited={[{ from }]} sources={sources} />
    </li>
  )
})

export function Notes({
  live: { notes, pages, step },
}: {
  live: ResearchLive
}) {
  const { t } = useTranslation()
  if (notes.length === 0 && step !== 'following') return null
  return (
    <section className="rs-noted">
      <h2 className="rs-title">{t('researchPage.work.notes')}</h2>
      <ol aria-live="polite">
        {notes.map((note) => (
          <Note key={note.text} note={note} sources={pages} />
        ))}
        {step === 'following' ? (
          <li className="rs-doing" data-next="" aria-hidden>
            <i />
            <span>
              {t(
                notes.length > 0
                  ? 'researchPage.work.next'
                  : 'researchPage.work.first',
              )}
            </span>
          </li>
        ) : null}
      </ol>
    </section>
  )
}
