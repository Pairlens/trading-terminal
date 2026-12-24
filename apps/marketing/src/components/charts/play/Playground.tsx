// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// The library, running. In the first screen it is a card with a few things to
// press. Scroll, and it grows until it is the whole window, with everything the
// library has. Scroll on, and it folds back into a card, still wearing what
// somebody put on it.
import {
  Button,
  Chip,
  ChipGroup,
  PauseIcon,
  PlayIcon,
  RoundButton,
} from '@pairlens/design-system'
import { reducedMotion } from '@pairlens/design-system/behaviors'
import { cx, ground } from '@pairlens/design-system/classes'
import { useEffect, useRef, useState } from 'react'
import { LiveChart, isSmall } from '../LiveChart'
import { StillChart } from '../StillChart'
import {
  CLEAR,
  SHORTCUTS,
  TIMELESS,
  TOOLS,
  TYPES,
  UNDO,
  drawnIn,
  firstDrawings,
} from '../bench'
import { HOUSE, OUTFITS, baselineOf } from '../look'
import {
  MIDDLE,
  history,
  push,
  setPace,
  setRunning,
  useLastBar,
  useRunning,
} from '../market'
import { Names } from './Names'
import { Onward } from './Onward'
import { Toybox } from './Toybox'
import { ALL_DRAWINGS } from './drawings'
import { Dresser, dressedIn } from './dress'
import { add, instanceOf, without } from './indicators'
import { codeOf } from './recipe'
import { SETS, surprise } from './sets'
import { useStage } from './useStage'
import { flood, sweep } from './wash'
import type { CSSProperties } from 'react'
import type {
  BuiltInIndicatorType,
  ChartType,
} from '@pairlens/fast-financial-charts'
import type { Look } from '../look'
import type { Point, Tab } from './Toybox'
import type { Drawing } from './drawings'
import type { Recipe } from './recipe'
import type { ChartSet } from './sets'
import { track } from '@/scripts/analytics-events'

function Price() {
  const { open, close } = useLastBar()
  return (
    <strong className={close >= open ? 'charts-up' : 'charts-down'}>
      ${Math.round(close).toLocaleString('en-US')}
    </strong>
  )
}

function Icon({ path }: { path: string }) {
  return (
    <svg
      aria-hidden="true"
      width="22"
      height="22"
      viewBox="0 0 19 19"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={path} />
    </svg>
  )
}

const played = (control: string, value: string) =>
  track('chart_skin_changed', { control, value })

const FIRST: Recipe = {
  type: 'candles',
  worn: [SHORTCUTS[0].one, SHORTCUTS[3].one],
  look: HOUSE,
}

/** What the look means for everything around the chart. */
const dressOf = (look: Look) =>
  look === HOUSE
    ? undefined
    : ({
        '--card': look.ground,
        '--foreground': look.text,
        '--background': look.ground,
        '--quiet': look.axis,
        '--up-text': look.rises,
        '--down-text': look.falls,
        '--letters': look.letters,
        '--round': look.round,
      } as CSSProperties)

/** The drawing behind a button of the short rail. */
const railed = TOOLS.map(
  ({ id }) => ALL_DRAWINGS.find(({ tool }) => tool === id) ?? null,
)

export default function Playground() {
  const road = useRef<HTMLDivElement>(null)
  const box = useRef<HTMLDivElement>(null)
  const plot = useRef<HTMLDivElement>(null)
  const chart = useRef<Dresser | null>(null)
  const open = useStage(road, box)

  const [recipe, setRecipe] = useState(FIRST)
  const [set, setSet] = useState<string | null>(null)
  const [tool, setTool] = useState<Drawing | null>(null)
  const [tab, setTab] = useState<Tab>('sets')
  const [chosen, setChosen] = useState<BuiltInIndicatorType | null>(null)
  const [quick, setQuick] = useState(false)
  const running = useRunning()
  /** Once somebody has done anything, nothing happens by itself any more. */
  const touched = useRef(false)
  const seen = useRef(false)

  const { type, worn, look } = recipe
  const timeless = type in TIMELESS
  const wears = (one: BuiltInIndicatorType) =>
    worn.some((other) => other.type === one)
  const others = worn.filter(
    ({ type: one }) => !SHORTCUTS.some((short) => short.one.type === one),
  ).length

  const change = (
    { drawings, ...next }: Partial<Recipe> & Pick<ChartSet, 'drawings'>,
    how?: 'sweep' | Point,
    of: string | null = null,
  ) => {
    const made = { ...recipe, ...next }
    if (how && chart.current && box.current && plot.current) {
      const { engine } = chart.current
      const { ground: under, text: edge } = made.look
      if (how === 'sweep')
        sweep(box.current, plot.current, engine, { ground: under, edge })
      else flood(box.current, engine, how, edge)
    }
    chart.current?.show(made)
    // A whole set brings its own drawings, or none.
    if (drawings || (of && of !== set))
      chart.current?.draw(drawings?.(history()) ?? [])
    setRecipe(made)
    setSet(of)
    setTool(null)
  }

  const wearSet = ({ id, type: next, worn: all, drawings }: ChartSet) =>
    change({ type: next, worn: all, drawings }, 'sweep', id)

  const pickTool = (next: Drawing | null) => {
    touched.current = true
    // These types have no time to draw on, so the candles come back first.
    if (timeless) change({ type: 'candles' }, 'sweep')
    setTool(next)
    chart.current?.engine.executeCommand({
      type: 'setActiveTool',
      payload: {
        tool: next?.tool ?? null,
        meta: next?.shape ? { preset: next.shape } : undefined,
      },
    })
    played('tool', next?.name ?? 'cursor')
  }
  const undo = () => chart.current?.engine.executeCommand({ type: 'undo' })
  const clear = () => {
    chart.current?.engine.executeCommand({ type: 'clearDrawings' })
    setTool(null)
  }
  const pickType = (next: ChartType) => {
    touched.current = true
    change({ type: next }, 'sweep', set)
    played('type', next)
  }
  const flip = (one: BuiltInIndicatorType) => {
    touched.current = true
    change({
      type: timeless ? 'candles' : type,
      worn: wears(one) ? without(worn, one) : add(worn, one),
    })
    played('indicator', one)
  }
  /** Shows an indicator while somebody only points at it. */
  const point = (one: BuiltInIndicatorType | null) => {
    if (timeless || (one && wears(one))) return
    chart.current?.show(one ? { ...recipe, worn: add(worn, one) } : recipe)
  }

  // The first time it is the whole window and nobody has touched anything, it
  // shows what it can do.
  useEffect(() => {
    if (!open) return
    if (!seen.current) played('window', 'opened')
    seen.current = true
    if (touched.current || reducedMotion()) return
    const timer = setTimeout(() => {
      if (touched.current) return
      touched.current = true
      wearSet(SETS[0])
    }, 900)
    return () => clearTimeout(timer)
  }, [open])

  // In the card a finger or a wheel always scrolls the page. In the whole
  // window a finger moves the chart sideways, and two of them zoom.
  useEffect(() => {
    chart.current?.engine.updateProps({
      interaction: {
        wheelZoom: open,
        dragPan: open || !isSmall(),
        keyboardShortcuts: false,
        drawingToolMode: 'single-use',
      },
    })
    const wheel = (event: WheelEvent) => {
      // A pinch on a trackpad says it is a wheel with Ctrl. Everything else that
      // goes up or down is for the page, and the chart never hears of it.
      const { ctrlKey, metaKey, deltaX, deltaY } = event
      if (!ctrlKey && !metaKey && Math.abs(deltaY) >= Math.abs(deltaX))
        event.stopPropagation()
    }
    const around = plot.current
    around?.addEventListener('wheel', wheel, { capture: true, passive: true })
    return () => around?.removeEventListener('wheel', wheel, { capture: true })
  }, [open])

  useEffect(() => () => setPace(1), [])

  const hint = timeless ? (
    <>
      <strong>{TYPES.find(({ value }) => value === type)?.label}.</strong> This
      one ignores time and only moves when the price does. Your drawings come
      back with the other types.
    </>
  ) : tool ? (
    <>
      <strong>{tool.name}.</strong> {tool.hint}
    </>
  ) : open ? (
    <>
      <strong>All yours.</strong> Press anything, draw on it, drag it, pinch it.
    </>
  ) : (
    <>
      <strong>Draw on it.</strong> Pick a tool, then drag on the chart. Drag a
      drawing to move it.
    </>
  )

  return (
    // The README of the library links to this name.
    <div ref={road} id="play" className="charts-road">
      <div className="charts-stage">
        <div
          ref={box}
          className={cx('charts-bench', ground('panel'))}
          style={dressOf(look)}
          data-dressed={look === HOUSE ? undefined : ''}
          data-wide={look.letters?.includes('Mono') ? '' : undefined}
          onPointerDownCapture={() => (touched.current = true)}
        >
          <div className="charts-bench-top">
            <p className="charts-price">
              <Price />
              <span>BTC-USD, a made-up market</span>
            </p>
            <div className="charts-push" inert={!open}>
              <RoundButton
                size="small"
                label="Push the price up"
                onClick={() => {
                  push(1500)
                  played('market', 'pushed up')
                }}
              >
                <Icon path="M9.5 15.5v-12M4 9l5.5-5.5L15 9" />
              </RoundButton>
              <RoundButton
                size="small"
                label="Push the price down"
                onClick={() => {
                  push(-1500)
                  played('market', 'pushed down')
                }}
              >
                <Icon path="M9.5 3.5v12M4 10l5.5 5.5L15 10" />
              </RoundButton>
            </div>
            <div className="charts-shortcuts">
              <div className="pds-chips">
                {others > 0 && (
                  <Chip
                    className="charts-more"
                    filled
                    onClick={() => {
                      setTab('indicators')
                      if (!open && road.current)
                        window.scrollTo({
                          top:
                            road.current.getBoundingClientRect().top +
                            window.scrollY,
                          behavior: 'smooth',
                        })
                    }}
                  >
                    {others} more
                  </Chip>
                )}
                {SHORTCUTS.map(({ name, hue, one }) => (
                  <Chip
                    key={name}
                    filled
                    hue={hue}
                    chosen={wears(one.type)}
                    onClick={() => flip(one.type)}
                  >
                    {name}
                  </Chip>
                ))}
              </div>
            </div>
            <div className="charts-fast" inert={!open}>
              <Chip
                filled
                chosen={quick}
                onClick={() => {
                  setPace(quick ? 1 : 12)
                  setQuick(!quick)
                  if (!quick && !running) setRunning(true)
                  played('market', quick ? 'normal' : 'fast')
                }}
              >
                Fast forward
              </Chip>
            </div>
            <Button
              variant="second"
              size="small"
              className="charts-pause"
              aria-label={running ? 'Pause the market' : 'Start the market'}
              onClick={() => {
                setRunning(!running)
                played('market', running ? 'paused' : 'started')
              }}
            >
              {running ? <PauseIcon size={16} /> : <PlayIcon size={16} />}
              <span>{running ? 'Pause the market' : 'Start the market'}</span>
            </Button>
          </div>

          <div className="charts-bench-body">
            <div
              className="charts-rail"
              role="group"
              aria-label="Drawing tools"
            >
              {TOOLS.map(({ id, name, icon }, at) => (
                <button
                  key={id}
                  type="button"
                  title={name}
                  aria-label={name}
                  aria-pressed={railed[at] === tool}
                  disabled={timeless}
                  onClick={() => pickTool(railed[at])}
                >
                  <Icon path={icon} />
                </button>
              ))}
              <button
                type="button"
                title="Undo"
                aria-label="Undo"
                disabled={timeless}
                onClick={undo}
              >
                <Icon path={UNDO} />
              </button>
              <button
                type="button"
                title="Clear the drawings"
                aria-label="Clear the drawings"
                disabled={timeless}
                onClick={clear}
              >
                <Icon path={CLEAR} />
              </button>
            </div>
            <div
              ref={plot}
              className="charts-plot charts-plot-main"
              data-drawing={tool ? '' : undefined}
            >
              <LiveChart
                label="A live candlestick chart drawn by the library, with a trend line, a level and a Fibonacci drawing on it"
                look={HOUSE}
                options={{
                  theme: dressedIn(HOUSE),
                  indicators: FIRST.worn.map((one) => instanceOf(one, HOUSE)),
                  drawings: firstDrawings(history()),
                  drawingStyleDefaults: drawnIn(HOUSE),
                  baselineConfig: baselineOf(HOUSE, MIDDLE),
                  onSizeChange: ({ width }) => chart.current?.resized(width),
                  onActiveToolChange: (active) => {
                    if (!active) setTool(null)
                  },
                }}
                onReady={(engine) => {
                  if (!plot.current) return
                  chart.current = new Dresser(engine, FIRST, plot.current)
                  return () => (chart.current = null)
                }}
              >
                <StillChart />
              </LiveChart>
              {!timeless && (
                <Names
                  recipe={recipe}
                  onChoose={
                    open
                      ? (one) => {
                          setChosen(one)
                          setTab('indicators')
                        }
                      : undefined
                  }
                />
              )}
            </div>
            <Toybox
              open={open}
              tab={tab}
              onTab={setTab}
              recipe={recipe}
              set={set}
              tool={tool}
              chosen={chosen}
              onChoose={setChosen}
              onSet={(next) => {
                wearSet(next)
                played('set', next.id)
              }}
              onType={pickType}
              onIndicator={flip}
              onPoint={point}
              onDial={(one, key, value) => {
                change({
                  worn: worn.map((other) =>
                    other.type === one
                      ? { ...other, params: { ...other.params, [key]: value } }
                      : other,
                  ),
                })
              }}
              onTool={(next) => pickTool(next === tool ? null : next)}
              onUndo={undo}
              onClear={clear}
              onLook={(next, name, from) => {
                change(
                  { look: next },
                  name.startsWith('own') ? undefined : from,
                  set,
                )
                played('look', name)
              }}
              onSurprise={(from) => {
                const looks = [HOUSE, ...OUTFITS].filter((one) => one !== look)
                const dealt = surprise()
                change(
                  {
                    ...dealt,
                    drawings: dealt.drawings ?? (() => []),
                    look: looks[Math.floor(Math.random() * looks.length)],
                  },
                  from,
                )
                played('surprise', 'dealt')
              }}
              onCopy={async () => {
                await navigator.clipboard.writeText(codeOf(recipe))
                played('code', 'copied')
              }}
            />
          </div>

          <ChipGroup
            filled
            label="Chart type"
            className="charts-types"
            options={TYPES.map((one) => ({ ...one, hue: 'green' }))}
            value={type}
            onValueChange={pickType}
          />
          <p className="charts-hint" aria-live="polite">
            {hint}
          </p>
          <Onward open={open} road={road} />
        </div>
      </div>
    </div>
  )
}
