// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// "How do I use my AI?": six requests, one open at a time. They turn by
// themselves on a wide screen. On a phone every turn would push the page under
// somebody's thumb, so there they wait to be pressed.
import { Answer, CheckIcon } from '@pairlens/design-system'
import { cx, hue } from '@pairlens/design-system/classes'
import { useEffect, useRef, useState } from 'react'
import { EXAMPLES } from './examples'
import { PauseToggle } from '@/components/PauseToggle'
import { SNAPSHOT_DATE } from '@/lib/market'
import { useAutoplay, useOnScreen } from '@/lib/motion'
import { track } from '@/scripts/analytics-events'

const TURN_MS = 6400

export default function GoOnAsk() {
  const list = useRef<HTMLDivElement>(null)
  const visible = useOnScreen(list)
  const [playing, setPlaying] = useAutoplay()
  // The last one keeps its content while it folds away.
  const [{ open, last }, setOpen] = useState({ open: 0, last: 0 })

  const show = (at: number) =>
    setOpen((was) => (was.open === at ? was : { open: at, last: was.open }))

  useEffect(() => {
    if (!playing || !visible || !matchMedia('(min-width: 861px)').matches) {
      return
    }
    const timer = setTimeout(() => show((open + 1) % EXAMPLES.length), TURN_MS)
    return () => clearTimeout(timer)
  }, [playing, visible, open])

  return (
    <>
      <div className="site-head">
        <Answer id="ask" question="How do I use my AI?">
          Chat with your chart.
        </Answer>
        <div className="ai-wide">
          <PauseToggle
            playing={playing}
            onChange={setPlaying}
            thing="the requests"
          />
        </div>
      </div>
      <p className="site-note mb-3">Example prices from {SNAPSHOT_DATE}.</p>
      <div ref={list} className="ai-asks">
        {EXAMPLES.map((example, at) => {
          const on = at === open
          return (
            <article
              key={example.id}
              className={cx('ai-ask', hue(example.hue))}
              data-open={on ? '' : undefined}
            >
              <h3>
                <button
                  type="button"
                  aria-expanded={on}
                  aria-controls={`ask-${example.id}`}
                  onClick={() => {
                    setPlaying(false)
                    show(at)
                    track('ask_example_opened', { example: example.id })
                  }}
                >
                  {example.ask}
                </button>
              </h3>
              <div id={`ask-${example.id}`} className="ai-fold" inert={!on}>
                <div>
                  {(on || at === last) && (
                    <div className="ai-answer desk-arrives">
                      <div className="ai-answer-words">
                        <ul>
                          {example.did.map((step) => (
                            <li key={step} className="desk-pop">
                              <CheckIcon size={13} />
                              {step}
                            </li>
                          ))}
                        </ul>
                        <p>{example.reply}</p>
                      </div>
                      <div className="ai-answer-screen">{example.screen}</div>
                    </div>
                  )}
                </div>
              </div>
            </article>
          )
        })}
      </div>
    </>
  )
}
