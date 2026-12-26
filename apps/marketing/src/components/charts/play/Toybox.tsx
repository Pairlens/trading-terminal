// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// Everything there is to change on the chart once it fills the window: whole
// sets, all the indicators, all the drawings and what it looks like. A column
// next to the chart, and on a phone a tray under it.
import { Button, Chip, ChipGroup } from '@pairlens/design-system'
import { hue } from '@pairlens/design-system/classes'
import { useState } from 'react'
import { TYPES } from '../bench'
import { HOUSE, OUTFITS, onGround } from '../look'
import { DRAWINGS, TOOL_COUNT } from './drawings'
import { ALL, find, indicatorOf, inkOf, paramsOf } from './indicators'
import { SETS } from './sets'
import type { MouseEvent, PointerEvent } from 'react'
import type {
  BuiltInIndicatorType,
  ChartType,
} from '@pairlens/fast-financial-charts'
import type { Look } from '../look'
import type { Drawing } from './drawings'
import type { ChartSet } from './sets'
import type { Recipe } from './recipe'

export type Tab = 'sets' | 'indicators' | 'draw' | 'types' | 'looks'

const TABS: ReadonlyArray<{ value: Tab; label: string }> = [
  { value: 'sets', label: 'Sets' },
  { value: 'indicators', label: 'Indicators' },
  { value: 'draw', label: 'Draw' },
  { value: 'types', label: 'Types' },
  { value: 'looks', label: 'Looks' },
]

export interface ToyboxProps {
  /** Nothing in here can be reached while the demo is a card. */
  open: boolean
  tab: Tab
  onTab: (tab: Tab) => void
  recipe: Recipe
  set: string | null
  tool: Drawing | null
  /** The indicator whose numbers are there to turn. */
  chosen: BuiltInIndicatorType | null
  onChoose: (type: BuiltInIndicatorType) => void
  onSet: (set: ChartSet) => void
  onType: (type: ChartType) => void
  onIndicator: (type: BuiltInIndicatorType) => void
  /** Somebody points at one, without pressing it. */
  onPoint: (type: BuiltInIndicatorType | null) => void
  onDial: (type: BuiltInIndicatorType, key: string, value: number) => void
  onTool: (tool: Drawing) => void
  onUndo: () => void
  onClear: () => void
  onLook: (look: Look, name: string, from: Point) => void
  onSurprise: (from: Point) => void
  onCopy: () => Promise<void>
}

export interface Point {
  x: number
  y: number
}

const middle = ({ currentTarget }: MouseEvent<HTMLElement>): Point => {
  const { left, top, width, height } = currentTarget.getBoundingClientRect()
  return { x: left + width / 2, y: top + height / 2 }
}
const byMouse = (event: PointerEvent, then: () => void) => {
  if (event.pointerType === 'mouse') then()
}

function Sets({ set, onSet }: Pick<ToyboxProps, 'set' | 'onSet'>) {
  return (
    <div className="charts-sets">
      {SETS.map((one) => (
        <button
          key={one.id}
          type="button"
          className={hue(one.hue)}
          aria-pressed={one.id === set}
          onClick={() => onSet(one)}
        >
          <svg viewBox="0 0 96 42" aria-hidden="true">
            {one.drawn.map((path) => (
              <path key={path} d={path} />
            ))}
          </svg>
          <strong>{one.name}</strong>
          <span>{one.of}</span>
        </button>
      ))}
    </div>
  )
}

const written = (value: number, step: number) =>
  step >= 1 ? String(value) : String(Number(value.toFixed(3)))

/** The indicators on the chart, and the numbers of the last one touched. */
function Dials({
  recipe: { worn, look },
  chosen,
  onChoose,
  onIndicator,
  onDial,
}: Pick<
  ToyboxProps,
  'recipe' | 'chosen' | 'onChoose' | 'onIndicator' | 'onDial'
>) {
  const one = worn.find(({ type }) => type === chosen) ?? worn.at(-1)
  if (!one) return null
  const { name, dials } = indicatorOf(one.type)
  const params = paramsOf(one)
  return (
    <section className="charts-dials">
      <h4>On the chart</h4>
      <div className="pds-chips charts-dials-names">
        {worn.map(({ type, ink }) => (
          <button
            key={type}
            type="button"
            aria-pressed={type === one.type}
            onClick={() => onChoose(type)}
          >
            <i style={{ background: inkOf(look, ink) }} />
            {indicatorOf(type).name}
          </button>
        ))}
      </div>
      <div className="charts-dials-one">
        <strong>{name}</strong>
        {dials.map(({ key, name: label, min, max, step }) => (
          <label key={key}>
            <span>{label}</span>
            <input
              type="range"
              min={min}
              max={max}
              step={step}
              value={params[key]}
              onChange={({ target }) =>
                onDial(one.type, key, target.valueAsNumber)
              }
            />
            <output>{written(params[key], step)}</output>
          </label>
        ))}
        {dials.length === 0 && <span>This one has no numbers to turn.</span>}
        <button type="button" onClick={() => onIndicator(one.type)}>
          Take it off
        </button>
      </div>
    </section>
  )
}

function Indicators(
  props: Pick<
    ToyboxProps,
    'recipe' | 'chosen' | 'onChoose' | 'onIndicator' | 'onPoint' | 'onDial'
  >,
) {
  const { recipe, onChoose, onIndicator, onPoint } = props
  const [words, setWords] = useState('')
  const on = new Set(recipe.worn.map(({ type }) => type))
  const found = find(words)
  return (
    <>
      <input
        type="search"
        className="charts-find"
        placeholder={`Find one of ${ALL.length}`}
        aria-label="Find an indicator"
        value={words}
        onChange={({ target }) => setWords(target.value)}
      />
      {!words && <Dials {...props} />}
      {found.map(({ name, indicators }) => (
        <section key={name} className="charts-group">
          <h4>{name}</h4>
          <div className="pds-chips">
            {indicators.map(({ type, name: label }) => (
              <Chip
                key={type}
                filled
                size="small"
                chosen={on.has(type)}
                onPointerEnter={(event) => byMouse(event, () => onPoint(type))}
                onPointerLeave={(event) => byMouse(event, () => onPoint(null))}
                onClick={() => {
                  onChoose(type)
                  onIndicator(type)
                }}
              >
                {label}
              </Chip>
            ))}
          </div>
        </section>
      ))}
      {found.length === 0 && (
        <p className="charts-none">Nothing called that. Try “band” or “RSI”.</p>
      )}
    </>
  )
}

function Drawings({
  tool,
  onTool,
  onUndo,
  onClear,
}: Pick<ToyboxProps, 'tool' | 'onTool' | 'onUndo' | 'onClear'>) {
  return (
    <>
      {/* Next to the chart these two are on the rail, which a phone has no room
          for. */}
      <section className="charts-group charts-group-phone">
        <h4>Gone wrong?</h4>
        <div className="pds-chips">
          <Chip filled size="small" onClick={onUndo}>
            Undo
          </Chip>
          <Chip filled size="small" onClick={onClear}>
            Clear all
          </Chip>
        </div>
      </section>
      {DRAWINGS.map(({ name, tools }) => (
        <section key={name} className="charts-group">
          <h4>{name}</h4>
          <div className="pds-chips">
            {tools.map((one) => (
              <Chip
                key={one.name}
                filled
                size="small"
                chosen={one === tool}
                onClick={() => onTool(one)}
              >
                {one.name}
              </Chip>
            ))}
          </div>
        </section>
      ))}
    </>
  )
}

const PAINTS = [
  { key: 'ground', name: 'Background' },
  { key: 'rises', name: 'Up' },
  { key: 'falls', name: 'Down' },
] as const

function Looks({
  recipe: { look },
  onLook,
}: Pick<ToyboxProps, 'recipe' | 'onLook'>) {
  const looks: ReadonlyArray<Look & { name: string }> = [
    { ...HOUSE, name: 'Ours' },
    ...OUTFITS,
  ]
  return (
    <>
      <div className="charts-looks">
        {looks.map(({ name, ...one }) => (
          <button
            key={name}
            type="button"
            aria-pressed={
              one.ground === look.ground &&
              one.rises === look.rises &&
              one.falls === look.falls
            }
            style={{
              background: one.ground,
              color: one.text,
              fontFamily: one.letters,
              borderRadius: one.round,
            }}
            onClick={(event) =>
              onLook(
                name === 'Ours'
                  ? HOUSE
                  : OUTFITS.find((outfit) => outfit.name === name)!,
                name,
                middle(event),
              )
            }
          >
            <svg viewBox="0 0 44 30" aria-hidden="true">
              <path d="M8 6v20M32 2v18" stroke={one.rises} />
              <path d="M4 11h8v10H4zM28 6h8v9h-8z" fill={one.rises} />
              <path d="M20 5v22" stroke={one.falls} />
              <path d="M16 9h8v12h-8z" fill={one.falls} />
            </svg>
            <strong>{name}</strong>
          </button>
        ))}
      </div>
      <section className="charts-group charts-paints">
        <h4>Or paint it yourself</h4>
        <div>
          {PAINTS.map(({ key, name }) => (
            <label key={key}>
              <input
                type="color"
                value={look[key]}
                onChange={({ target, currentTarget }) => {
                  const { left, top, width, height } =
                    currentTarget.getBoundingClientRect()
                  onLook(
                    key === 'ground'
                      ? onGround(look, target.value)
                      : {
                          ...look,
                          [key]: target.value,
                          ...(key === 'rises' && { line: target.value }),
                        },
                    `own ${key}`,
                    { x: left + width / 2, y: top + height / 2 },
                  )
                }}
              />
              <span>{name}</span>
            </label>
          ))}
        </div>
      </section>
    </>
  )
}

/** Nobody clicks with a finger. */
const onAPhone = (hint: string) =>
  hint.replace('double-click', 'tap twice').replace('Click', 'Tap')

export function Toybox(props: ToyboxProps) {
  const { open, tab, onTab, recipe, tool, onTool, onType } = props
  const { onSurprise, onCopy } = props
  const [copied, setCopied] = useState(false)
  return (
    <aside
      className="charts-toys"
      aria-label={`Everything on the chart: sets, ${ALL.length} indicators, ${TOOL_COUNT} drawing tools, looks`}
      inert={!open}
    >
      <div className="charts-toys-in">
        <div
          className="charts-toys-tabs"
          role="group"
          aria-label="What to change"
        >
          {TABS.map(({ value, label }) => (
            <button
              key={value}
              type="button"
              id={`toys-${value}`}
              aria-pressed={value === tab}
              onClick={() => onTab(value)}
            >
              {label}
            </button>
          ))}
        </div>
        <div key={tab} className="charts-toys-body" data-tab={tab}>
          {tab === 'sets' && <Sets {...props} />}
          {tab === 'indicators' && <Indicators {...props} />}
          {tab === 'draw' && <Drawings {...props} />}
          {tab === 'types' && (
            <ChipGroup
              filled
              label="Chart type"
              options={TYPES}
              value={recipe.type}
              onValueChange={onType}
            />
          )}
          {tab === 'looks' && <Looks {...props} />}
        </div>
        {tool && (
          <p className="charts-toys-hint">
            <span>
              <strong>{tool.name}.</strong> {onAPhone(tool.hint)}
            </span>
            <button type="button" onClick={() => onTool(tool)}>
              Put it down
            </button>
          </p>
        )}
        <div className="charts-toys-foot">
          <Button size="small" onClick={(event) => onSurprise(middle(event))}>
            Surprise me
          </Button>
          <Button
            variant="second"
            size="small"
            onClick={() =>
              void onCopy().then(() => {
                setCopied(true)
                setTimeout(() => setCopied(false), 1800)
              })
            }
          >
            {copied ? 'Copied' : 'Copy the code'}
          </Button>
        </div>
      </div>
    </aside>
  )
}
