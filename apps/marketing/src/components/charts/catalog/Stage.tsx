// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// One card of the catalog, as big as the window and running. It opens out of
// the card that was pressed, goes from one to the next, and closes into the card
// it is at by then. The card is a link to itself, so every one of them has an
// address that opens it.
import {
  ArrowUpIcon,
  Chip,
  CloseIcon,
  CodeBlock,
  RoundButton,
} from '@pairlens/design-system'
import { cx, ground } from '@pairlens/design-system/classes'
import { useEffect, useRef, useState } from 'react'
import { LiveChart } from '../LiveChart'
import { QUIET, themeOf } from '../look'
import { ALL_DRAWINGS } from '../play/drawings'
import { indicatorOf, paramsOf } from '../play/indicators'
import { RIGHT, Showcase, codeFor } from './showcase'
import type { Field } from '@pairlens/design-system/classes'
import type { CatalogName } from './pages'
import type { Numbers, Shown } from './showcase'
import { grow, shrink } from '@/lib/grow'
import { track } from '@/scripts/analytics-events'

const PICTURES = [['.stage-still', '.catalog-plate']] as const
const WORDS = [['.stage-name', '.catalog-name']] as const

/** The card says it all, and is where the words are. */
interface Open {
  card: HTMLElement
  shown: Shown
  name: string
  says: string
  on: Field
  picture: string
}

const cards = () =>
  Array.from(document.querySelectorAll<HTMLElement>('[data-card]'))

function read(card: HTMLElement): Open {
  const { kind, type, on, color } = card.dataset
  const text = (part: string) => card.querySelector(part)?.textContent ?? ''
  return {
    card,
    shown: { kind, type, color } as Shown,
    name: text('.catalog-name'),
    says: text('.catalog-says'),
    on: on as Field,
    picture: card.querySelector('.catalog-plate')?.innerHTML ?? '',
  }
}

/** The address of a card, without a step in the history: Back leaves the page,
 * as it did before. */
const address = (slug = '') =>
  history.replaceState(
    history.state,
    '',
    slug ? `#${slug}` : location.pathname + location.search,
  )

const written = (value: number, step: number) =>
  step >= 1 ? String(value) : String(Number(value.toFixed(3)))

export interface StageProps {
  catalog: CatalogName
  /** The ready-made shapes, which are one tool. */
  shapes?: ReadonlyArray<string>
}

export default function Stage({ catalog, shapes = [] }: StageProps) {
  const dialog = useRef<HTMLDialogElement>(null)
  const showcase = useRef<Showcase | null>(null)
  const closing = useRef(false)
  const [open, setOpen] = useState<Open | null>(null)
  const [ready, setReady] = useState(false)
  const [numbers, setNumbers] = useState<Numbers>({})
  /** What is in somebody's hand: the tool, or one of its shapes. */
  const [held, setHeld] = useState<string | null>(null)
  /** The picture is over the chart until the chart shows the same. */
  const [still, setStill] = useState(true)
  const now = useRef<Open | null>(null)
  now.current = open

  const show = (card: HTMLElement) => {
    const next = read(card)
    setOpen(next)
    setNumbers({})
    setHeld(null)
    setStill(true)
    address(card.id)
    track('catalog_item_opened', { catalog, item: card.id })
  }

  // A press on a card, and an address that ends in one.
  useEffect(() => {
    const press = (event: MouseEvent) => {
      const { target, button, metaKey, ctrlKey, shiftKey, altKey } = event
      const card = (target as Element).closest<HTMLElement>('[data-card]')
      if (!card || button || metaKey || ctrlKey || shiftKey || altKey) return
      event.preventDefault()
      show(card)
    }
    const arrive = () => {
      const card = document.getElementById(location.hash.slice(1))
      if (card?.matches('[data-card]') && card !== now.current?.card) show(card)
    }
    arrive()
    document.addEventListener('click', press)
    addEventListener('hashchange', arrive)
    return () => {
      document.removeEventListener('click', press)
      removeEventListener('hashchange', arrive)
      document.documentElement.removeAttribute('data-staged')
    }
  }, [])

  const card = open?.card
  useEffect(() => {
    const stage = dialog.current
    if (!stage || !card || stage.open) return
    stage.showModal()
    // Not on a slider: the arrows are for the next card.
    stage.focus()
    document.documentElement.setAttribute('data-staged', '')
    grow({ stage, tile: card, pictures: PICTURES, words: WORDS })
  }, [card])

  // The chart shows what is open. The picture lets go of it a moment later.
  useEffect(() => {
    if (!open || !ready) return
    showcase.current?.show(open.shown)
    const timer = setTimeout(() => setStill(false), 420)
    return () => clearTimeout(timer)
  }, [open, ready])

  const close = async () => {
    const stage = dialog.current
    if (!stage || !card || closing.current) return
    closing.current = true
    setStill(true)
    setHeld(null)
    showcase.current?.arm(null)
    // It may be another card than the one it opened from.
    card.removeAttribute('data-wait')
    const { top, bottom } = card.getBoundingClientRect()
    if (top < 90 || bottom > innerHeight)
      card.scrollIntoView({ block: 'center', behavior: 'instant' })
    stage.setAttribute('data-closing', '')
    await shrink({ stage, tile: card, pictures: PICTURES, words: WORDS })
    stage.close()
    stage.removeAttribute('data-closing')
    // What it was held at while it was on its way.
    for (const move of stage.getAnimations({ subtree: true })) move.cancel()
    document.documentElement.removeAttribute('data-staged')
    address()
    card.focus({ preventScroll: true })
    closing.current = false
    setOpen(null)
  }

  /** The next one that is not hidden by the search, and round the corner. */
  const step = (by: number) => {
    if (!open || closing.current) return
    const all = cards().filter((one) => !one.closest('[hidden]'))
    const at = all.indexOf(open.card)
    show(all[(at + by + all.length) % all.length])
  }

  const shown = open?.shown
  const dials = shown?.kind === 'indicator' ? indicatorOf(shown.type).dials : []
  const params =
    shown?.kind === 'indicator'
      ? paramsOf({ type: shown.type, params: numbers, ink: 0 })
      : {}
  const drawing =
    shown?.kind === 'drawing'
      ? ALL_DRAWINGS.find(({ tool }) => tool === shown.type)
      : undefined
  const turn = (key: string, value: number) => {
    if (!open) return
    const next = { ...numbers, [key]: value }
    setNumbers(next)
    showcase.current?.turn(open.shown, next)
  }
  const hold = (what: string, preset?: string) => {
    if (!drawing) return
    const next = held === what ? null : what
    setHeld(next)
    showcase.current?.arm(next === null ? null : drawing.tool, preset)
  }

  return (
    <dialog
      ref={dialog}
      tabIndex={-1}
      className={cx('catalog-stage', open && ground(open.on))}
      aria-labelledby="stage-name"
      onCancel={(event) => {
        event.preventDefault()
        void close()
      }}
      onKeyDown={({ key, target }) => {
        // On a slider the arrows turn the number.
        if (target instanceof HTMLInputElement) return
        if (key === 'ArrowLeft') step(-1)
        if (key === 'ArrowRight') step(1)
      }}
    >
      <div className="stage-plate" data-held={held ? '' : undefined}>
        <LiveChart
          label={
            open ? `${open.name}, on a made-up market that keeps moving` : ''
          }
          look={QUIET}
          options={{
            theme: themeOf(QUIET),
            interaction: {
              wheelZoom: true,
              keyboardShortcuts: false,
              drawingToolMode: 'single-use',
            },
            timeScale: { rightOffset: RIGHT },
            onActiveToolChange: (active) => {
              if (!active) setHeld(null)
            },
          }}
          onReady={(chart) => {
            showcase.current = new Showcase(chart)
            setReady(true)
            return () => {
              showcase.current = null
              setReady(false)
            }
          }}
        >
          <span hidden />
        </LiveChart>
        <div
          className="stage-still"
          data-gone={still ? undefined : ''}
          aria-hidden="true"
          dangerouslySetInnerHTML={{ __html: open?.picture ?? '' }}
        />
      </div>
      <div className="stage-side">
        <h2 id="stage-name" className="stage-name">
          {open?.name}
        </h2>
        <p className="stage-says">{open?.says}</p>
        {dials.length > 0 && (
          <div className="stage-dials">
            {dials.map(({ key, name, min, max, step: by }) => (
              <label key={key}>
                <span>{name}</span>
                <input
                  type="range"
                  min={min}
                  max={max}
                  step={by}
                  value={params[key]}
                  onChange={({ target }) => turn(key, target.valueAsNumber)}
                />
                <output>{written(params[key], by)}</output>
              </label>
            ))}
          </div>
        )}
        {drawing && (
          <div className="stage-draw">
            {drawing.tool === 'path' ? (
              <div className="pds-chips">
                {shapes.map((shape) => (
                  <Chip
                    key={shape}
                    filled
                    chosen={held === shape}
                    onClick={() => hold(shape, shape)}
                  >
                    {shape}
                  </Chip>
                ))}
              </div>
            ) : (
              <Chip
                filled
                chosen={held === drawing.tool}
                onClick={() => hold(drawing.tool)}
              >
                {held ? 'Put it down' : 'Draw one yourself'}
              </Chip>
            )}
            <p>{held ? drawing.hint : 'Or drag the points of this one.'}</p>
          </div>
        )}
        {open && (
          <CodeBlock key={open.card.id} className="stage-code">
            {codeFor(open.shown, numbers)}
          </CodeBlock>
        )}
      </div>
      <div className="stage-foot">
        <RoundButton label="The one before" onClick={() => step(-1)}>
          <ArrowUpIcon className="stage-before" />
        </RoundButton>
        <RoundButton label="The next one" onClick={() => step(1)}>
          <ArrowUpIcon className="stage-next" />
        </RoundButton>
      </div>
      <RoundButton
        className="stage-close"
        label="Close"
        onClick={() => void close()}
      >
        <CloseIcon />
      </RoundButton>
    </dialog>
  )
}
