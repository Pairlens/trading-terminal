// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// Six tiles that change places the way panes do in the terminal: dragged, or
// one handle after the other. Four of them hold a clip that opens over the
// whole wall.
import {
  Button,
  CloseIcon,
  ExpandIcon,
  GripIcon,
  LogoTile,
  Logos,
  RoundButton,
  Tile,
  TileCorner,
} from '@pairlens/design-system'
import { cx, hue } from '@pairlens/design-system/classes'
import { reducedMotion } from '@pairlens/design-system/behaviors'
import { useEffect, useRef, useState } from 'react'
import type { DragEvent } from 'react'
import type { Field } from '@pairlens/design-system/classes'
import { Clip } from '@/components/Clip'
import { ASSISTANTS } from '@/lib/assistants'
import { useAutoplay } from '@/lib/motion'
import { track } from '@/scripts/analytics-events'

interface Feature {
  id: string
  /** In the words of the buttons: "Pick up Python". */
  short: string
  hue: Field
  title: string
  text: string
  clip?: { name: string; label: string }
}

const FEATURES: ReadonlyArray<Feature> = [
  {
    id: 'python',
    short: 'Python',
    hue: 'gold',
    title: 'Python that draws on the chart',
    text: 'numpy, pandas and 82 indicator functions.',
    clip: {
      name: 'indicators-wide',
      label:
        'A clip: a SuperTrend script is edited in Python and the chart next to it redraws',
    },
  },
  {
    id: 'alerts',
    short: 'Alerts',
    hue: 'orange',
    title: 'A tap on the shoulder',
    text: 'Price alerts on screen or on Telegram.',
  },
  {
    id: 'ai',
    short: 'Your AI',
    hue: 'iris',
    title: 'Bring your own AI',
    text: 'A key, a sign-in, or a model on your machine.',
  },
  {
    id: 'exits',
    short: 'Exits',
    hue: 'green',
    title: 'Exits wired to the order',
    text: 'Take profits and a stop, as steps you can read.',
    clip: {
      name: 'workflows-wide',
      label:
        'A clip: a stop loss is wired under three take profits on a canvas',
    },
  },
  {
    id: 'plugins',
    short: 'Plugins',
    hue: 'magenta',
    title: 'Add a market in one click',
    text: 'Exchanges, AI models and themes install the same way.',
    clip: {
      name: 'plugins-wide',
      label:
        'A clip: the Kalshi connector is installed and the prediction board fills with its markets',
    },
  },
  {
    id: 'workspaces',
    short: 'Workspaces',
    hue: 'cyan',
    title: 'Save the whole desk',
    text: 'Keep one for every market, or share it in the store.',
    clip: {
      name: 'workspaces-wide',
      label:
        'A clip: a market heatmap is added to a desk and the whole terminal turns violet',
    },
  },
]

type How = 'drag' | 'handles' | 'button'

const px = (value: number) => `${value.toFixed(1)}px`

/** One clip over the whole wall, growing out of the tile it belongs to. */
function Theatre({
  feature,
  from,
  onClose,
}: {
  feature: Feature & Required<Pick<Feature, 'clip'>>
  from: HTMLElement | null
  onClose: () => void
}) {
  const stage = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const element = stage.current
    if (!element) return
    element.querySelector('button')?.focus({ preventScroll: true })
    if (!from || reducedMotion()) return
    const all = element.getBoundingClientRect()
    const tile = from.getBoundingClientRect()
    const inset = [
      tile.top - all.top,
      all.right - tile.right,
      all.bottom - tile.bottom,
      tile.left - all.left,
    ].map(px)
    element.animate(
      [
        { clipPath: `inset(${inset.join(' ')} round 14px)` },
        { clipPath: 'inset(0px 0px 0px 0px round 14px)' },
      ],
      { duration: 480, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' },
    )
  }, [from])

  return (
    <div
      ref={stage}
      role="dialog"
      aria-label={feature.title}
      className={cx('home-theatre', hue(feature.hue))}
      onKeyDown={(event) => {
        if (event.key === 'Escape') onClose()
      }}
    >
      <div className="home-theatre-head">
        <div>
          <h3>{feature.title}</h3>
          <p>{feature.text}</p>
        </div>
        <RoundButton label="Close the clip" onClick={onClose}>
          <CloseIcon />
        </RoundButton>
      </div>
      <div className="home-theatre-screen">
        <Clip {...feature.clip} playing />
      </div>
    </div>
  )
}

export default function MoveWall() {
  const [order, setOrder] = useState(() => FEATURES.map((_, at) => at))
  /** The place whose handle was pressed, waiting for a second one. */
  const [held, setHeld] = useState<number | null>(null)
  const [swapped, setSwapped] = useState<{
    places: Array<number>
    run: number
  }>({ places: [], run: 0 })
  const [playing, setPlaying] = useAutoplay()
  const [open, setOpen] = useState<Feature | null>(null)
  const opener = useRef<HTMLElement | null>(null)

  const swap = (a: number, b: number, how: How) => {
    setHeld(null)
    if (a === b) return
    setOrder((was) => {
      const next = [...was]
      next[a] = was[b]
      next[b] = was[a]
      return next
    })
    setSwapped((was) => ({ places: [a, b], run: was.run + 1 }))
    track('tiles_swapped', { how })
  }

  const swapTwo = () => {
    const a = Math.floor(Math.random() * order.length)
    const others = order.length - 1
    const b = (a + 1 + Math.floor(Math.random() * others)) % order.length
    swap(a, b, 'button')
  }

  const press = (place: number) => {
    if (held === null) setHeld(place)
    else swap(held, place, 'handles')
  }

  const drop = (event: DragEvent, place: number) => {
    event.preventDefault()
    const from = Number.parseInt(event.dataTransfer.getData('text/plain'), 10)
    if (from >= 0 && from < order.length) swap(from, place, 'drag')
  }

  const close = () => {
    setOpen(null)
    opener.current?.focus({ preventScroll: true })
  }

  const handle = (place: number, { short }: Feature) => {
    if (held === null) return `Pick up ${short}`
    return held === place ? `Put ${short} back` : `Swap with ${short}`
  }

  return (
    <>
      <div className="home-wall-intro">
        <p>
          Drag one onto another, or tap two handles to swap them. Panes in
          Pairlens move like this too. The clips are the real terminal
          <span className="home-wide">, so open one and watch</span>.
        </p>
        <div className="pds-row">
          <Button variant="second" onClick={swapTwo}>
            Swap two for me
          </Button>
          <Button variant="second" onClick={() => setPlaying(!playing)}>
            {playing ? 'Pause the clips' : 'Play the clips'}
          </Button>
        </div>
      </div>
      <div className="home-wall-holder">
        <div className="home-wall">
          {order.map((at, place) => {
            const feature = FEATURES[at]
            const moved = swapped.places.includes(place)
            return (
              <div
                key={place}
                className="home-cell"
                draggable
                onDragStart={(event) => {
                  event.dataTransfer.effectAllowed = 'move'
                  event.dataTransfer.setData('text/plain', String(place))
                }}
                onDragOver={(event) => event.preventDefault()}
                onDrop={(event) => drop(event, place)}
              >
                <Tile
                  // A new key replays the landing for the two that moved.
                  key={moved ? `${feature.id}-${swapped.run}` : feature.id}
                  title={feature.title}
                  text={feature.text}
                  hue={feature.hue}
                  className={cx(
                    moved && 'home-landed',
                    held === place && 'home-held',
                  )}
                  picture={
                    feature.clip ? (
                      <>
                        <Clip
                          {...feature.clip}
                          playing={playing && open === null}
                        />
                        <RoundButton
                          size="small"
                          className="home-expand"
                          label={`Watch it bigger: ${feature.title}`}
                          onClick={(event) => {
                            opener.current = event.currentTarget
                            setOpen(feature)
                            track('clip_opened', { clip: feature.id })
                          }}
                        >
                          <ExpandIcon />
                        </RoundButton>
                      </>
                    ) : feature.id === 'alerts' ? (
                      <img
                        className="home-alert"
                        src="/screens/price-alert.webp"
                        alt="A price alert step set to go off above a price"
                        loading="lazy"
                        draggable={false}
                      />
                    ) : undefined
                  }
                  corner={
                    <>
                      {feature.id === 'ai' && (
                        <Logos className="home-brains">
                          {ASSISTANTS.map(({ name, logo }) => (
                            <LogoTile key={name} src={logo} alt={name} />
                          ))}
                        </Logos>
                      )}
                      <TileCorner
                        label={handle(place, feature)}
                        aria-pressed={held === place}
                        onClick={() => press(place)}
                      >
                        <GripIcon size={16} />
                      </TileCorner>
                    </>
                  }
                />
              </div>
            )
          })}
        </div>
        {open?.clip && (
          <Theatre
            feature={{ ...open, clip: open.clip }}
            from={opener.current?.closest<HTMLElement>('.home-cell') ?? null}
            onClose={close}
          />
        )}
      </div>
    </>
  )
}
