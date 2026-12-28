// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// Six tiles that change places the way panes do in the terminal
// (src/lib/moving-tiles.ts). Four of them hold a clip that opens over the whole
// wall.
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
import { cx, tileHue } from '@pairlens/design-system/classes'
import { useEffect, useRef, useState } from 'react'
import type { TileHue } from '@pairlens/design-system/classes'
import { Clip } from '@/components/Clip'
import { ASSISTANTS } from '@/lib/assistants'
import { grow, shrink } from '@/lib/grow'
import { useAutoplay } from '@/lib/motion'
import { useMovingTiles } from '@/lib/moving-tiles'
import { track } from '@/scripts/analytics-events'

interface Feature {
  id: string
  /** In the words of the buttons: "Pick up Python". */
  short: string
  hue: TileHue
  title: string
  text: string
  clip?: { name: string; label: string; className?: string }
}

/** The wall stands on cyan, so no tile is cyan. */
const FEATURES: ReadonlyArray<Feature> = [
  {
    id: 'workspaces',
    short: 'Workspaces',
    hue: 'gold',
    title: 'Save your layout',
    text: 'Switch between workspaces for stocks, crypto and other markets.',
    clip: {
      name: 'workspaces-wide',
      label:
        'A clip: a panel is dragged to the other side of a market heatmap, then five saved desks open one after the other',
    },
  },
  {
    id: 'alerts',
    short: 'Alerts',
    hue: 'orange',
    title: 'Set a price alert',
    text: 'Get notified on screen or on Telegram when a price crosses your level.',
  },
  {
    id: 'ai',
    short: 'Your AI',
    hue: 'iris',
    title: 'Bring your own AI',
    text: 'Connect an AI provider or run a model on your computer.',
  },
  {
    id: 'python',
    short: 'Python',
    hue: 'cream',
    title: 'Write your own indicators',
    text: 'Run Python on live charts with NumPy, pandas and 82 indicator functions.',
    clip: {
      name: 'indicators-wide',
      label:
        'A clip: one number in a Python script is dragged, and a rainbow of averages opens and closes on a live Bitcoin chart',
    },
  },
  {
    id: 'plugins',
    short: 'Plugins',
    hue: 'magenta',
    title: 'Add a market',
    text: 'Install an exchange, AI provider or theme from the Plugin Store.',
    clip: {
      name: 'plugins-wide',
      label:
        'A clip: Polymarket is installed from its page in the store, and the prediction board fills with its markets',
    },
  },
  {
    id: 'exits',
    short: 'Exits',
    hue: 'green',
    title: 'Plan your exits',
    text: 'Set a stop loss and take profit at several prices.',
    clip: {
      name: 'workflows-wide',
      label:
        'A clip: a stop loss joins two take profits on a canvas, and its level is dragged on the chart',
      // The chart is on the right of it, and a tile does not show all of it.
      className: 'home-clip-right',
    },
  },
]

/** The parts of an open clip, and where they come from in the tile. */
const PICTURES = [
  ['video', 'video'],
  ['.pds-round', '.pds-tile-corner'],
] as const
const WORDS = [
  ['h3', '.pds-tile-title'],
  ['p', '.pds-tile-text'],
] as const

/** One clip over the whole wall. It grows out of the tile it belongs to, and
 * goes back into it. */
function Theatre({
  feature,
  tile,
  onClosed,
}: {
  feature: Feature & Required<Pick<Feature, 'clip'>>
  tile: HTMLElement
  onClosed: () => void
}) {
  const stage = useRef<HTMLDivElement>(null)
  const closing = useRef(false)
  const gone = useRef(false)

  useEffect(() => {
    const element = stage.current
    if (!element) return
    element.querySelector('button')?.focus({ preventScroll: true })
    grow({ stage: element, tile, pictures: PICTURES, words: WORDS })
    gone.current = false
    return () => {
      gone.current = true
    }
  }, [tile])

  const close = async () => {
    const element = stage.current
    if (!element || closing.current) return
    closing.current = true
    // The clip in the tile goes on from the picture this one stopped at.
    const clip = element.querySelector('video')
    const small = tile.querySelector('video')
    clip?.pause()
    if (clip?.readyState && small?.readyState)
      small.currentTime = clip.currentTime
    const twins = { stage: element, tile, pictures: PICTURES, words: WORDS }
    await shrink(twins)
    // Another clip may have been opened in the meantime.
    if (!gone.current) onClosed()
  }

  return (
    <div
      ref={stage}
      role="dialog"
      aria-label={feature.title}
      // A click on the clip keeps the focus in here, for Escape.
      tabIndex={-1}
      className={cx('home-theatre', tileHue(feature.hue))}
      onKeyDown={(event) => {
        if (event.key === 'Escape') void close()
      }}
    >
      <div className="home-theatre-head">
        <h3>{feature.title}</h3>
        <p>{feature.text}</p>
      </div>
      <RoundButton label="Close the clip" onClick={() => void close()}>
        <CloseIcon />
      </RoundButton>
      <Clip {...feature.clip} playing />
    </div>
  )
}

export default function MoveWall() {
  const { board, order, tile, swap, gap, status } = useMovingTiles({
    names: FEATURES.map(({ short }) => short),
    onMove: (how) => track('tiles_swapped', { how, board: 'wall' }),
  })
  const [playing, setPlaying] = useAutoplay()
  const [open, setOpen] = useState<Feature | null>(null)
  const opener = useRef<HTMLElement | null>(null)

  const swapTwo = () => {
    const a = Math.floor(Math.random() * order.length)
    const others = order.length - 1
    const b = (a + 1 + Math.floor(Math.random() * others)) % order.length
    swap(a, b)
  }

  const closed = () => {
    setOpen(null)
    opener.current?.focus({ preventScroll: true })
  }
  const from = opener.current?.closest<HTMLElement>('.home-cell')

  return (
    <>
      <div className="home-wall-intro">
        <p>
          Choose your tools, theme and layout. Drag one tile onto another or tap
          two handles to swap them.
          <span className="home-wide">
            {' '}
            Open a clip to see Pairlens in action.
          </span>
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
        <div className="home-wall moving" {...board}>
          {/* In the order of their places, so the keyboard follows the wall. */}
          {order.map((at) => {
            const feature = FEATURES[at]
            const { cell, grip, label } = tile(at)
            return (
              <div key={feature.id} className="home-cell" {...cell}>
                <Tile
                  title={feature.title}
                  text={feature.text}
                  hue={feature.hue}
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
                        alt="A message over the chart: BTC-USDT rose above 49,000, the price now is 49,639.8"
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
                      <TileCorner label={label} {...grip}>
                        <GripIcon size={16} />
                      </TileCorner>
                    </>
                  }
                />
              </div>
            )
          })}
          <div className="moving-gap" style={gap} />
        </div>
        <p className="pds-hidden" role="status">
          {status}
        </p>
        {open?.clip && from && (
          <Theatre
            key={open.id}
            feature={{ ...open, clip: open.clip }}
            tile={from}
            onClosed={closed}
          />
        )}
      </div>
    </>
  )
}
