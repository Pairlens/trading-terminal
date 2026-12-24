// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// Nobody knows how much a million ticks a second is. So the same number is told
// as two real days on the stock market, and the bars take exactly as long as those
// days would. After a measurement that is on the device that reads the page.
import { reducedMotion } from '@pairlens/design-system/behaviors'
import { useEffect, useRef, useState } from 'react'
import { DAYS, PEAK, inWords, times } from './days'
import { PauseToggle } from '@/components/PauseToggle'

export function Scale({
  rate,
  race,
}: {
  /** Ticks a second. */
  rate: number
  /** Goes up by one every time the bars have to run. */
  race: number
}) {
  const list = useRef<HTMLUListElement>(null)
  const speed = useRef(rate)
  speed.current = rate
  /** Seconds since the bars started. */
  const clock = useRef(0)
  const [seen, setSeen] = useState(false)
  const [playing, setPlaying] = useState(true)
  /** Without motion, the bars are simply full. */
  const [still, setStill] = useState(false)

  useEffect(() => {
    if (reducedMotion()) return setStill(true)
    if (!list.current) return
    const observer = new IntersectionObserver(
      ([{ isIntersecting }]) => setSeen(isIntersecting),
      { threshold: 0.3 },
    )
    observer.observe(list.current)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (!race) return
    clock.current = 0
    setPlaying(true)
  }, [race])

  useEffect(() => {
    const rows = [...(list.current?.children ?? [])] as Array<HTMLElement>
    if (!seen || !playing || still) return
    // Pressed again when the day was over.
    if (clock.current * speed.current >= DAYS[DAYS.length - 1].trades)
      clock.current = 0
    let before = performance.now()
    let frame = 0
    const step = (now: number) => {
      clock.current += Math.max(0, now - before) / 1000
      before = now
      const ticks = clock.current * speed.current
      let over = true
      rows.forEach((row, i) => {
        const { trades } = DAYS[i]
        const done = Math.min(1, ticks / trades)
        row.style.setProperty('--done', done.toFixed(4))
        const count = row.querySelector('output')
        if (count)
          count.textContent = Math.round(done * trades).toLocaleString('en-US')
        if (done < 1) over = false
      })
      if (over) setPlaying(false)
      else frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [seen, playing, still, race])

  const ahead = times(rate)
  return (
    <div className="charts-scale">
      <div>
        <h3>
          A whole day on the stock market goes by in {inWords(rate, DAYS[1])}.
        </h3>
        {!still && (
          <PauseToggle
            playing={playing}
            onChange={setPlaying}
            thing="the trading day"
          />
        )}
      </div>
      <p>
        Every trade is a tick on a chart. The bars run through all the trades of
        a real day at that speed.
      </p>
      <ul ref={list}>
        {DAYS.map((day) => (
          <li key={day.name}>
            <h4>{day.name}</h4>
            <strong>{inWords(rate, day)}</strong>
            <i aria-hidden="true">
              <b />
            </i>
            <p>
              <span>
                <output aria-live="off">
                  {day.trades.toLocaleString('en-US')}
                </output>{' '}
                trades
              </span>{' '}
              <span>
                {day.what}{' '}
                <a href={day.source} target="_blank" rel="noreferrer">
                  {day.from}
                </a>
                {day.after}
              </span>
            </p>
          </li>
        ))}
      </ul>
      {ahead >= 2 && (
        <p>
          The busiest second those US stocks have had since 2024 brought{' '}
          {PEAK.toLocaleString('en-US')} messages about trades.{' '}
          {rate.toLocaleString('en-US')} is {ahead} times that.
        </p>
      )}
    </div>
  )
}
