// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// Two shells, straight on the page: no window around them, because that is what
// the page is about. They play what was recorded in session.ts and start over.
// Who gets no movement reads the end of it.
import { reducedMotion } from '@pairlens/design-system/behaviors'
import { cx } from '@pairlens/design-system/classes'
import { useEffect, useRef, useState } from 'react'
import { LENGTH, SHELLS, coloured, screenAt } from './session'
import type { Shown } from './session'
import { PauseToggle } from '@/components/PauseToggle'
import { Typed } from '@/components/Typed'
import { useAutoplay, useOnScreen } from '@/lib/motion'

const screensAt = (seconds: number) =>
  SHELLS.map((steps) => screenAt(steps, seconds))
const END = screensAt(LENGTH)

export default function Shell() {
  const box = useRef<HTMLDivElement>(null)
  const visible = useOnScreen(box, 0.08)
  const [playing, setPlaying] = useAutoplay()
  const clock = useRef(0)
  const [screens, setScreens] = useState(END)
  /** `fresh` is the page before any script, where the stylesheet decides whether
   * the end of the recording is shown. */
  const [mood, setMood] = useState<'fresh' | 'still' | 'live'>('fresh')

  useEffect(() => {
    if (reducedMotion()) setMood('still')
  }, [])

  useEffect(() => {
    if (!playing || !visible) return
    setMood('live')
    let frame: number
    let before = performance.now()
    let said = ''
    const tick = (now: number) => {
      // A tab that was away does not catch up.
      clock.current += Math.min(0.1, (now - before) / 1000)
      before = now
      if (clock.current > LENGTH) clock.current = 0
      const next = screensAt(clock.current)
      const text = JSON.stringify(next)
      if (text !== said) {
        said = text
        setScreens(next)
      }
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [playing, visible])

  return (
    <div ref={box} className={cx('headless-shell', `headless-${mood}`)}>
      {/* What is typed there, once and in order, for people who listen. */}
      <ul className="pds-hidden">
        {SHELLS.flat().map(({ command }) => (
          <li key={command}>{command}</li>
        ))}
      </ul>
      {screens.map((blocks, index) => (
        <Lines key={index} blocks={blocks} />
      ))}
      <PauseToggle playing={playing} onChange={setPlaying} thing="the shells" />
    </div>
  )
}

function Lines({ blocks }: { blocks: ReadonlyArray<Shown> }) {
  return (
    <pre aria-hidden="true">
      {blocks.map(({ command, output }, index) => (
        <div key={index}>
          <span className="headless-prompt">$ </span>
          <b>
            <Typed text={command} />
          </b>
          {index === blocks.length - 1 && !output && (
            <i className="headless-cursor" />
          )}
          {output && (
            <div className="headless-output">
              {coloured(output).map(({ text, colour }, part) =>
                colour ? (
                  <span key={part} className={`headless-${colour}`}>
                    {text}
                  </span>
                ) : (
                  text
                ),
              )}
            </div>
          )}
        </div>
      ))}
    </pre>
  )
}
