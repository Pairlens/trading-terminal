// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// Everything about the look that can be changed by hand.
import { cx } from '@pairlens/design-system/classes'
import { useDeferredValue } from 'react'
import { Backdrop } from './Backdrop'
import { FEW, Picture, TWO } from './Picture'
import { BACKDROPS, backdropOf } from './backdrops'
import { BRUSHES, brushOf } from './brushes'
import { FACES, GRIDS, linesOf } from './costumes'
import { LETTERS, lettersOf } from './letters'
import type { CSSProperties, ReactNode } from 'react'
import type { BackdropName } from './backdrops'
import type { BrushName, Dial } from './brushes'
import type { Costume, GridName } from './costumes'
import type { LettersName } from './letters'

const keysOf = <T extends string>(of: Record<T, unknown>) =>
  Object.keys(of) as Array<T>

const PAINTS = [
  { key: 'ground', name: 'Background' },
  { key: 'ink', name: 'Letters' },
  { key: 'up', name: 'Up' },
  { key: 'down', name: 'Down' },
  { key: 'lines', name: 'Lines' },
] as const

const DIALS: ReadonlyArray<{ key: Dial; name: string; min: number }> = [
  { key: 'width', name: 'Width', min: 0.1 },
  { key: 'round', name: 'Corners', min: 0 },
  { key: 'glow', name: 'Glow', min: 0 },
]

function Group({
  title,
  now,
  children,
}: {
  title: string
  /** What is chosen, by name. The buttons only show it. */
  now?: string
  children: ReactNode
}) {
  return (
    <section>
      <h3>
        {title} {now && <span>{now}</span>}
      </h3>
      {children}
    </section>
  )
}

function Tile({
  name,
  chosen,
  onPress,
  className,
  style,
  children,
}: {
  name: string
  chosen: boolean
  onPress: () => void
  className?: string
  style?: CSSProperties
  children: ReactNode
}) {
  return (
    <button
      type="button"
      className={cx('wardrobe-tile', className)}
      title={name}
      aria-label={name}
      aria-pressed={chosen}
      style={style}
      onClick={onPress}
    >
      {children}
    </button>
  )
}

function Slide({
  name,
  value,
  min = 0,
  max = 1,
  step = 0.05,
  disabled,
  className,
  onChange,
}: {
  name: string
  value: number
  min?: number
  max?: number
  step?: number
  disabled?: boolean
  className?: string
  onChange: (value: number) => void
}) {
  return (
    <label className={cx('wardrobe-slide', className)}>
      <span>{name}</span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        style={{ '--to': (value - min) / (max - min) } as CSSProperties}
        onChange={({ target }) => onChange(target.valueAsNumber)}
      />
    </label>
  )
}

/** The first whole emoji, or letter, somebody typed last. */
const oneFace = (typed: string, before: string) => {
  const all = [...new Intl.Segmenter().segment(typed.trim())].map(
    ({ segment }) => segment,
  )
  return all.filter((face) => face !== before).at(-1) ?? all[0] ?? before
}

export interface BenchProps {
  wears: Costume
  /** How far the colours are turned, in degrees. */
  hue: number
  onHue: (hue: number) => void
  /** `open` when the candles are other ones now. */
  onChange: (change: Partial<Costume>, what: string, open?: boolean) => void
}

export function Bench({ wears, hue, onHue, onChange }: BenchProps) {
  // The small pictures may be a moment late. The chart may not.
  const calm = useDeferredValue(wears)
  const { dials } = brushOf(wears.brush)
  const faces = wears.brush === 'faces'
  const another = () => {
    const now = FACES.findIndex(([up]) => up === wears.faces[0])
    onChange({ faces: FACES[(now + 1) % FACES.length] }, 'faces', true)
  }
  return (
    <div className="wardrobe-bench">
      <Group title="Colors">
        <div className="wardrobe-paints">
          {PAINTS.map(({ key, name }) => (
            <label key={key}>
              <input
                type="color"
                value={key === 'lines' ? linesOf(wears) : wears[key]}
                onChange={({ target }) =>
                  onChange({ [key]: target.value }, `own ${key}`)
                }
              />
              <span>{name}</span>
            </label>
          ))}
        </div>
        <Slide
          name="Turn all of them"
          className="wardrobe-hue"
          max={360}
          step={2}
          value={hue}
          onChange={onHue}
        />
      </Group>

      <Group title="Candles" now={brushOf(wears.brush).name}>
        <div className="wardrobe-tiles">
          {keysOf(BRUSHES).map((name: BrushName) => (
            <Tile
              key={name}
              name={brushOf(name).name}
              chosen={name === wears.brush}
              onPress={() =>
                onChange(
                  { brush: name, width: brushOf(name).width },
                  `candles ${name}`,
                  true,
                )
              }
            >
              <Picture
                bars={name === 'line' || name === 'hills' ? FEW : TWO}
                wears={{ ...calm, brush: name, width: 0.72, glow: 0 }}
              />
            </Tile>
          ))}
        </div>
        <div className="wardrobe-dials">
          {faces ? (
            <>
              {(['Up', 'Down'] as const).map((name, at) => (
                <label key={name} className="wardrobe-face">
                  <span>{name}</span>
                  <input
                    type="text"
                    value={wears.faces[at]}
                    onFocus={({ target }) => target.select()}
                    onChange={({ target }) => {
                      const next = [...wears.faces] as [string, string]
                      next[at] = oneFace(target.value, wears.faces[at])
                      onChange({ faces: next }, 'faces')
                    }}
                  />
                </label>
              ))}
              <button type="button" onClick={another}>
                Two others
              </button>
            </>
          ) : (
            DIALS.map(({ key, name, min }) => (
              <Slide
                key={key}
                name={name}
                min={min}
                value={wears[key]}
                disabled={!dials.includes(key)}
                onChange={(value) => onChange({ [key]: value }, key)}
              />
            ))
          )}
        </div>
      </Group>

      <Group title="Behind them" now={backdropOf(wears.backdrop).name}>
        <div className="wardrobe-tiles wardrobe-tiles-behind">
          {keysOf(BACKDROPS).map((name: BackdropName) => (
            <Tile
              key={name}
              name={backdropOf(name).name}
              chosen={name === wears.backdrop}
              style={{ background: calm.ground }}
              onPress={() => onChange({ backdrop: name }, `behind ${name}`)}
            >
              <Backdrop wears={{ ...calm, backdrop: name }} />
            </Tile>
          ))}
        </div>
      </Group>

      <Group title="Letters" now={lettersOf(wears.letters).name}>
        <div className="wardrobe-tiles wardrobe-tiles-letters">
          {keysOf(LETTERS).map((name: LettersName) => (
            <Tile
              key={name}
              name={lettersOf(name).name}
              chosen={name === wears.letters}
              onPress={() => onChange({ letters: name }, `letters ${name}`)}
            >
              <b
                style={{
                  fontFamily: lettersOf(name).family,
                  fontSize: `${lettersOf(name).size ?? 1}em`,
                }}
              >
                Ag
              </b>
            </Tile>
          ))}
        </div>
        <h3>
          Lines <span>{GRIDS[wears.grid].name}</span>
        </h3>
        <div className="wardrobe-tiles wardrobe-tiles-letters">
          {keysOf(GRIDS).map((name: GridName) => (
            <Tile
              key={name}
              name={GRIDS[name].name}
              chosen={name === wears.grid}
              onPress={() => onChange({ grid: name }, `lines ${name}`)}
            >
              <i className="wardrobe-lines" data-grid={name} />
            </Tile>
          ))}
        </div>
      </Group>
    </div>
  )
}
