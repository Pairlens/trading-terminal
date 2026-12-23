// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// "Can I ...?": eight things people ask about a license, each with its answer
// and its own colour. The questions turn by themselves until somebody picks one.
import { Bubble } from '@pairlens/design-system'
import { cx, hue } from '@pairlens/design-system/classes'
import { useEffect, useRef, useState } from 'react'
import { PERMISSIONS } from './content'
import type { Field } from '@pairlens/design-system/classes'
import { PauseToggle } from '@/components/PauseToggle'
import { useAutoplay, useOnScreen } from '@/lib/motion'
import { track } from '@/scripts/analytics-events'

const TURN_MS = 3600

const capital = (text: string) => text[0].toUpperCase() + text.slice(1)

export default function PermissionQuiz() {
  const section = useRef<HTMLElement>(null)
  const visible = useOnScreen(section, 0.4)
  const [playing, setPlaying] = useAutoplay()
  // `under` keeps the last colour on the ground while the new one pours.
  const [now, setNow] = useState<{ at: number; under: Field; run: number }>({
    at: 0,
    under: PERMISSIONS[0].hue,
    run: 0,
  })
  const current = PERMISSIONS[now.at]

  const show = (at: number) =>
    setNow((was) =>
      was.at === at
        ? was
        : { at, under: PERMISSIONS[was.at].hue, run: was.run + 1 },
    )

  useEffect(() => {
    if (!playing || !visible) return
    const timer = setTimeout(
      () => show((now.at + 1) % PERMISSIONS.length),
      TURN_MS,
    )
    return () => clearTimeout(timer)
  }, [playing, visible, now.at])

  return (
    <section
      ref={section}
      aria-labelledby="can-i"
      className={cx('pds-field pds-band lic-can', hue(now.under))}
    >
      {now.run > 0 && (
        <span
          key={now.run}
          aria-hidden="true"
          className={cx('lic-can-pour', hue(current.hue))}
        />
      )}
      <div className="site-head">
        <h2 id="can-i" className="pds-heading">
          <Bubble>Can I {current.thing}?</Bubble>
        </h2>
        <PauseToggle
          playing={playing}
          onChange={setPlaying}
          thing="the questions"
        />
      </div>
      <div className="lic-can-picks" role="group" aria-label="Questions">
        {PERMISSIONS.map((permission, index) => (
          <button
            key={permission.thing}
            type="button"
            className="pds-chip pds-chip-filled"
            aria-pressed={index === now.at}
            onClick={() => {
              setPlaying(false)
              show(index)
              track('license_question_picked', { question: permission.thing })
            }}
          >
            {capital(permission.thing)}
          </button>
        ))}
      </div>
      <div aria-live={playing ? 'off' : 'polite'}>
        <div className="lic-can-answer">
          <p
            key={now.at}
            className={cx(
              'lic-can-word',
              now.run > 0 && 'lic-can-land',
              current.answer.length > 5 && 'lic-can-word-long',
            )}
          >
            {current.answer}
          </p>
        </div>
        <p className="lic-can-why">{current.why}</p>
      </div>
    </section>
  )
}
