// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// The chart next to the 52 tools on /charts/ai-tools. A press on any of them
// runs it here, with the call and its answer under the chart. The list itself is
// plain HTML: this listens to it.
import { useEffect, useRef, useState } from 'react'
import { LiveChart } from '../LiveChart'
import { StillChart } from '../StillChart'
import { HOUSE } from '../look'
import { Bench } from './agent'
import { brief, pictureIn } from './brief'
import { bubbles } from './yours'
import { AI_TOOLS } from './tools'
import type { ChartEngine } from '@pairlens/fast-financial-charts'
import type { Note, Place } from './agent'
import { useOnScreen } from '@/lib/motion'
import { track } from '@/scripts/analytics-events'

const TOOLS = AI_TOOLS.flatMap(({ tools }) => tools)
/** What is there before anybody has pressed anything. */
const FIRST = 'addIndicator'

const buttonOf = (name: string) =>
  document.querySelector<HTMLElement>(`[data-run="${name}"]`)

/** The tool that is on the chart now, in the list. */
function mark(name: string) {
  for (const one of document.querySelectorAll('[data-run][aria-current]'))
    one.removeAttribute('aria-current')
  buttonOf(name)?.setAttribute('aria-current', 'true')
}

function Line({ note, onGrow }: { note: Note; onGrow: () => void }) {
  if (note.kind === 'call')
    return (
      <p data-note={note.own ? 'own' : 'before'}>
        <b>{note.tool}</b>({note.params && brief(note.params)})
      </p>
    )
  if (note.kind === 'heard')
    return (
      <p data-note="heard">
        heard <b>{note.event}</b>
      </p>
    )
  if (note.kind === 'trouble') return <p data-note="trouble">{note.text}</p>
  const picture = pictureIn(note.value)
  return (
    <p data-note="answer">
      {note.value === undefined ? 'done' : brief(note.value)}
      {picture && (
        <img
          src={picture}
          alt="The chart, as the agent gets it"
          onLoad={onGrow}
        />
      )}
    </p>
  )
}

export default function AiBench() {
  const box = useRef<HTMLDivElement>(null)
  const notes = useRef<HTMLDivElement>(null)
  const bench = useRef<Bench | null>(null)
  /** Pressed before the chart was there. */
  const wanted = useRef<string | null>(null)
  const pressed = useRef(false)
  const [ready, setReady] = useState(false)
  const [lines, setLines] = useState<ReadonlyArray<Note>>([])
  const [place, setPlace] = useState<Place | null>(null)
  const seen = useOnScreen(box)

  const run = (name: string) => {
    const tool = TOOLS.find((one) => one.name === name)
    if (!tool) return
    mark(name)
    if (!bench.current) wanted.current = name
    else void bench.current.run(tool)
  }

  useEffect(() => {
    const press = ({ target }: MouseEvent) => {
      const name = (target as Element).closest<HTMLElement>('[data-run]')
        ?.dataset.run
      if (!name) return
      pressed.current = true
      run(name)
      track('catalog_tool_run', { tool: name })
    }
    document.addEventListener('click', press)
    return () => document.removeEventListener('click', press)
  }, [])

  // One runs on its own, so that it is clear what a press does.
  useEffect(() => {
    if (!ready || !seen || pressed.current) return
    const timer = setTimeout(() => {
      if (pressed.current) return
      pressed.current = true
      const asked = location.hash.slice(1)
      run(buttonOf(asked) ? asked : FIRST)
    }, 700)
    return () => clearTimeout(timer)
  }, [ready, seen])

  /** The newest line is the one to read, and an answer from its question on. */
  const follow = () => {
    const list = notes.current
    const last = list?.lastElementChild
    if (!list || !last) return
    const first = last.matches('[data-note="answer"]')
      ? last.previousElementSibling
      : last
    list.scrollTop += (first ?? last).getBoundingClientRect().top
    list.scrollTop -= list.getBoundingClientRect().top + 10
  }
  useEffect(follow, [lines])

  const start = (engine: ChartEngine) => {
    let stop = () => {}
    let gone = false
    void import('@pairlens/fast-financial-charts/mcp').then(
      ({ createChartMcpAdapter }) => {
        if (gone) return
        const made = new Bench(engine, createChartMcpAdapter(engine), HOUSE, {
          note: (note) => setLines((all) => [...all, note]),
          point: setPlace,
          clear: () => setLines([]),
        })
        const deaf = engine.subscribe((event) => made.hear(event))
        stop = () => {
          made.stop()
          deaf()
        }
        made.clean()
        bench.current = made
        setReady(true)
        if (wanted.current) run(wanted.current)
      },
    )
    return () => {
      gone = true
      stop()
      bench.current = null
      setReady(false)
    }
  }

  return (
    <div ref={box} className="ai-bench dark pds-panel">
      <div className="ai-chart">
        <LiveChart
          label="A chart of a made-up market. The tools in the list work on it."
          look={HOUSE}
          live={false}
          options={{
            plugins: { customSeries: [bubbles] },
            interaction: { wheelZoom: false, keyboardShortcuts: false },
          }}
          onReady={start}
        >
          <StillChart />
        </LiveChart>
        {place?.y !== undefined && (
          <i className="ai-level" style={{ top: place.y }}>
            y: {Math.round(place.y)}
          </i>
        )}
        {place?.x !== undefined && (
          <i className="ai-moment" style={{ left: place.x }}>
            x: {Math.round(place.x)}
          </i>
        )}
      </div>
      <div
        ref={notes}
        className="ai-notes"
        role="log"
        tabIndex={0}
        aria-label="What the agent called, and the answers"
      >
        {lines.length === 0 ? (
          <p data-note="before">Press a tool to run it on this chart.</p>
        ) : (
          lines.map((note, at) => <Line key={at} note={note} onGrow={follow} />)
        )}
      </div>
    </div>
  )
}
