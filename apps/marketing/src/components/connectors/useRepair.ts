// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// What the library does when its line breaks. The line is the recording of
// OKX, so it can be broken here as often as somebody likes; what happens next
// is the published package, and every time on screen was measured.
import { useCallback, useEffect, useRef, useState } from 'react'
import { STILL } from './still'
import { createReplay } from './replay'
import { loadRecording } from './useBook'
import type { Happening, Replay } from './replay'
import type { Book, Exchange } from '@pairlens/fast-exchange-connectors'

export type Break = 'cut' | 'lose' | 'sleep'

export interface Line {
  /** Seconds since it broke. */
  at: number
  text: string
}

export interface Repair {
  bids: Book['bids']
  asks: Book['asks']
  /** The one that was tried last, and what came of it. */
  how: Break | null
  isBroken: boolean
  isAsleep: boolean
  log: ReadonlyArray<Line>
  /** How long it took, once it is whole again. */
  took: number | null
}

/** One message on its way, for the picture of the line. */
export interface Passed {
  when: number
  what: Happening
  levels: number
}

/** How long the lid stays shut on the page. The library is told of an hour. */
const NIGHT_MS = 1600
const HOUR_MS = 3_600_000

const START: Repair = {
  ...STILL,
  how: null,
  isBroken: false,
  isAsleep: false,
  log: [],
  took: null,
}

const BROKEN: Record<Break, string> = {
  cut: 'The connection is cut',
  lose: 'One message never arrives',
  sleep: 'The laptop wakes up. The old line is dead, and nothing says so',
}

export function useRepair(running: boolean) {
  const [shown, setShown] = useState<Repair>(START)
  /** What went over the line lately, read by the picture for every frame. */
  const passed = useRef<Array<Passed>>([])
  const line = useRef<{ replay: Replay; broke: Break | null } | null>(null)

  useEffect(() => {
    if (!running) return
    let over = false
    let exchange: Exchange | null = null
    let latest: Book | null = null
    let since = 0
    const put = (part: Partial<Repair>) =>
      setShown((old) => ({ ...old, ...part }))
    const note = (text: string) =>
      setShown((old) => ({
        ...old,
        log: [...old.log, { at: (performance.now() - since) / 1000, text }],
      }))
    const begin = (how: Break) => {
      since = performance.now()
      put({
        how,
        isBroken: true,
        isAsleep: false,
        took: null,
        log: [{ at: 0, text: BROKEN[how] }],
      })
    }

    const hear = (what: Happening, levels: number) => {
      const now = performance.now()
      passed.current.push({ when: now, what, levels })
      if (passed.current.length > 400) passed.current.splice(0, 100)
      const broke = line.current?.broke
      if (what === 'asleep') {
        put({ how: 'sleep', isAsleep: true, took: null, log: [] })
        return
      }
      if (!broke) return
      if (what === 'cut' || what === 'lost' || what === 'awake') begin(broke)
      if (what === 'left')
        note(
          'The next one does not follow the last. This book has a hole in it',
        )
      if (what === 'opened') note('Connected again')
      if (what === 'asked') note('Asks for the whole book')
      if (what === 'whole') {
        note(`${levels} levels, sorted and checked. Live again`)
        line.current!.broke = null
        put({ isBroken: false, took: (now - since) / 1000 })
      }
    }

    const start = async () => {
      const [{ createExchange }, { okx }, recording] = await Promise.all([
        import('@pairlens/fast-exchange-connectors'),
        import('@pairlens/fast-exchange-connectors/okx'),
        loadRecording(),
      ])
      if (over) return
      const replay = createReplay(recording, hear)
      line.current = { replay, broke: null }
      exchange = createExchange(okx, { network: replay.network })
      exchange.watchBook(
        { base: 'BTC', quote: 'USDT' },
        (book) => {
          latest = book
        },
        (state) => {
          if (state.is !== 'waiting' || !line.current?.broke) return
          // In the same moment as the cut, which is written down first.
          const wait = (state.retryInMs / 1000).toFixed(2)
          setTimeout(() => note(`Noticed. The next try is in ${wait} seconds`))
        },
      )
    }
    void start()

    const draw = setInterval(() => {
      if (latest)
        put({ bids: latest.bids.slice(0, 8), asks: latest.asks.slice(0, 8) })
      latest = null
    }, 120)
    return () => {
      over = true
      clearInterval(draw)
      exchange?.close()
      line.current?.replay.stop()
      line.current = null
      put({ isBroken: false, isAsleep: false })
    }
  }, [running])

  /** Does one of the three. False while the last one is still being mended. */
  const breakIt = useCallback((how: Break): boolean => {
    const here = line.current
    if (!here || here.broke) return false
    here.broke = how
    const { replay } = here
    if (how === 'cut') replay.cut()
    if (how === 'lose') replay.lose()
    if (how === 'sleep') {
      replay.sleep()
      setTimeout(() => replay.wake(HOUR_MS), NIGHT_MS)
    }
    return true
  }, [])

  return { shown, passed, breakIt }
}
