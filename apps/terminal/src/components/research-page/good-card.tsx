// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * How long the answer holds, and what happens when it does not any more.
 *
 * It tells you, and that is all it does until the switch is on: another look
 * is the user's own AI and the user's own bill. Turned on, blue grows out of
 * the switch, so that nobody wonders later why a report came by itself.
 */
import { useId } from 'react'
import { useTranslation } from 'react-i18next'

import type { ResearchEntry } from '@/stores/research-store'
import { track } from '@/lib/analytics-events'
import { dayText } from '@/lib/format-time'
import { Words, slot } from '@/components/chrome/words'
import { useResearchStore } from '@/stores/research-store'
import { goodSentence, priceText } from '@/components/research-page/words'

export function GoodCard({ entry }: { entry: ResearchEntry }) {
  const { t, i18n } = useTranslation()
  const name = useId()
  const note = useId()
  const change = useResearchStore((state) => state.change)
  const { id, good, out, again } = entry
  if (!good) return null
  const { price, day } = good
  const figure = (value: number | undefined) =>
    price && value !== undefined ? (
      <span className="rs-value">{priceText(price.ref, value)}</span>
    ) : null

  return (
    <section
      className="rs-good"
      data-on={again && !out ? '' : undefined}
      data-out={out ? '' : undefined}
    >
      <p>
        {out ? (
          t('researchPage.good.was', { day: dayText(day, i18n.language) })
        ) : (
          <Words
            text={goodSentence(t, good, {
              day: slot('day'),
              above: slot('above'),
              below: slot('below'),
            })}
            slots={{
              day: (
                <span className="rs-value">{dayText(day, i18n.language)}</span>
              ),
              above: figure(price?.above),
              below: figure(price?.below),
            }}
          />
        )}
      </p>
      {good.because === 'event' && good.event && !out ? (
        <p className="rs-good-why">
          {t('researchPage.good.eventOn', {
            day: dayText(day, i18n.language),
            event: good.event,
          })}
        </p>
      ) : null}
      <div className="rs-good-row">
        <b id={name}>
          {t(out ? 'researchPage.good.againLate' : 'researchPage.good.again')}
        </b>
        <button
          type="button"
          role="switch"
          className="rs-switch"
          aria-checked={again}
          aria-labelledby={name}
          aria-describedby={note}
          onClick={() => {
            track('research_again_set', { on: !again })
            change(id, () => ({ again: !again }))
          }}
        />
        <p id={note}>
          {t(
            again ? 'researchPage.good.againOn' : 'researchPage.good.againOff',
          )}
        </p>
      </div>
    </section>
  )
}
