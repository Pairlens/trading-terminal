// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The two pages with the bust: hello, and in you go. The last one prints what
 * you picked on a receipt, and its button is the order button, so the first
 * time you hold it is not the first time it costs something.
 */
import { useTranslation } from 'react-i18next'

import { TourTitle, TourWords } from './tour-words'

import frontUrl from '@/components/entry/bust-front.webp'
import lookUrl from '@/components/entry/bust-look.webp'
import { Bust } from '@/components/entry/bust'

export function WelcomePage({ phone }: { phone: boolean }) {
  const { t } = useTranslation()
  return (
    <>
      <div className="tour-welcome">
        <TourTitle id="welcome" />
        <p className="tour-hello-line" data-leaves="">
          {t('onboarding.welcome.sub')}
        </p>
      </div>
      <img
        src={phone ? lookUrl : frontUrl}
        alt=""
        draggable={false}
        className="tour-statue"
      />
    </>
  )
}

export type ReceiptLine = { label: string; value: string }

export function ReadyPage({
  phone,
  lines,
}: {
  phone: boolean
  lines: ReadonlyArray<ReceiptLine>
}) {
  const { t } = useTranslation()
  return (
    <>
      <Bust className="tour-bust" />
      <div className="tour-receipt" data-tears="">
        <h2 aria-hidden>Pairlens</h2>
        <dl>
          {lines.map(({ label, value }) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        <p>{t('onboarding.summary.sub')}</p>
      </div>
      <TourWords
        id="summary"
        sub={t(phone ? 'onboarding.summary.slide' : 'onboarding.summary.hold')}
      />
    </>
  )
}
