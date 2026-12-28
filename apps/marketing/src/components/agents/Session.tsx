// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// An agent at work: the conversation in its terminal, and beside it the film of
// the desktop app doing what it says. The words follow the film, so a pause
// stops both. Whoever gets no film (less movement, a phone that saves power, no
// scripts) reads the whole conversation next to its last picture.
import { useEffect, useRef, useState } from 'react'
import { progressAt } from './sessions'
import type { AgentSession } from './sessions'
import { Clip } from '@/components/Clip'
import { PauseToggle } from '@/components/PauseToggle'
import { useAutoplay } from '@/lib/motion'

export default function Session({ session }: { session: AgentSession }) {
  const { id, lines, label } = session
  const [playing, setPlaying] = useAutoplay()
  const [{ shown, typed }, setProgress] = useState({ shown: 0, typed: 0 })
  /** `still`: nothing has moved, and nothing will by itself. `fresh` is the page
   * before any script, where the stylesheet decides. */
  const [mood, setMood] = useState<'fresh' | 'still' | 'live'>('fresh')

  useEffect(() => {
    if (playing) setMood('live')
    else if (shown === 0) setMood('still')
  }, [playing, shown])

  const follow = (seconds: number) => {
    const next = progressAt(lines, seconds)
    setProgress((was) =>
      was.shown === next.shown && was.typed === next.typed ? was : next,
    )
  }
  const film = (size: 'wide' | 'phone') => (
    <div className={`agents-film agents-film-${size}`}>
      <Clip
        name={`agents-${id}-${size}`}
        label={label}
        playing={playing}
        onTime={follow}
        onRefused={() => setPlaying(false)}
      />
      <img
        className="agents-end"
        src={`/screens/agents-${id}-${size}-end.webp`}
        alt=""
        loading="lazy"
        decoding="async"
      />
    </div>
  )

  return (
    <div className={`agents-session agents-${mood}`}>
      <div className="agents-window">
        <p className="agents-window-name">
          <img src="/logos/anthropic.webp" alt="" width="26" height="26" />
          Claude Code
        </p>
        <Conversation lines={lines} shown={shown} typed={typed} />
      </div>
      <div className="agents-screen">
        {film('wide')}
        {film('phone')}
        <PauseToggle
          playing={playing}
          onChange={setPlaying}
          thing="the film"
          size="small"
        />
      </div>
    </div>
  )
}

/** Every line is on the page from the start, so nothing moves when one comes
 * and a screen reader has them all. A window that is too low for them scrolls
 * up by itself, like a terminal. */
function Conversation({
  lines,
  shown,
  typed,
}: {
  lines: AgentSession['lines']
  shown: number
  typed: number
}) {
  const list = useRef<HTMLOListElement>(null)
  const [up, setUp] = useState(0)

  useEffect(() => {
    const element = list.current
    if (!element) return
    const place = () => {
      const last = element.children[shown - 1] as HTMLElement | undefined
      const end = last ? last.offsetTop + last.offsetHeight : 0
      setUp(Math.max(0, end - element.parentElement!.clientHeight))
    }
    place()
    const watch = new ResizeObserver(place)
    watch.observe(element.parentElement!)
    return () => watch.disconnect()
  }, [shown])

  return (
    <div className="agents-lines">
      <ol ref={list} style={{ transform: `translateY(${-up}px)` }}>
        {lines.map((line, index) => {
          const letters =
            index === shown - 1 && line.is === 'ask' ? typed : Infinity
          return (
            <li
              key={line.at}
              className={`agents-${line.is}`}
              data-shown={index < shown || undefined}
              data-now={index === shown - 1 || undefined}
            >
              {line.is === 'tool' ? (
                <>
                  <span>{line.text}</span> {line.about}
                </>
              ) : (
                <>
                  {line.text.slice(0, letters)}
                  <i>{line.text.slice(letters)}</i>
                </>
              )}
            </li>
          )
        })}
      </ol>
    </div>
  )
}
