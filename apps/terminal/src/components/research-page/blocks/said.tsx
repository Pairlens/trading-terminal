// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** Words: what people said about it, and the ways it can go. */
import { useTranslation } from 'react-i18next'

import type { CasesBlock, QuotesBlock } from '@/lib/research/report'
import type { ResearchSource } from '@/lib/research/web'
import { dateText } from '@/lib/format-time'
import { Cites, Column } from '@/components/research-page/kit'

export function QuotesView({
  block: { title, said },
  sources,
}: {
  block: QuotesBlock
  sources: ReadonlyArray<ResearchSource>
}) {
  const { i18n } = useTranslation()
  return (
    <Column title={title}>
      <ul className="rs-said">
        {said.map(({ who, role, at, quote, from }) => (
          <li key={quote}>
            <blockquote>
              <q>{quote}</q>
            </blockquote>
            <p>
              <b>{who}</b>
              <span>
                {[role, at === undefined ? '' : dateText(at, i18n.language)]
                  .filter(Boolean)
                  .join(', ')}
              </span>
            </p>
            <Cites cited={[{ from, quote }]} sources={sources} />
          </li>
        ))}
      </ul>
    </Column>
  )
}

export function CasesView({ block: { title, cases } }: { block: CasesBlock }) {
  const { t } = useTranslation()
  return (
    <Column title={title}>
      <ul className="rs-cases">
        {cases.map(({ title: name, text, needs, sign }) => (
          <li key={name}>
            <b>{name}</b>
            <p>{text}</p>
            {needs.length > 0 ? (
              <div>
                <small>{t('researchPage.block.needs')}</small>
                <ul>
                  {needs.map((need) => (
                    <li key={need}>{need}</li>
                  ))}
                </ul>
              </div>
            ) : null}
            {sign ? (
              <div data-sign="">
                <small>{t('researchPage.block.sign')}</small>
                <p>{sign}</p>
              </div>
            ) : null}
          </li>
        ))}
      </ul>
    </Column>
  )
}
