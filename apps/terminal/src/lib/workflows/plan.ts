// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A workflow read as a plan: which prices it acts at, when, and what that
 * comes to for an order of a given size.
 *
 * It answers with what the engine does (`packages/workflow-engine`), not with
 * what the picture suggests. So an exit set by percent is measured from the
 * fill, a limit order set by percent from the price at the moment the step
 * runs, and a step behind a check only counts when nothing else has to be
 * true for it to happen.
 *
 * Money is for the order itself, before fees.
 */
import type { StepLike } from './step-text'

export type PlanSide = 'buy' | 'sell'

export type PlanEdge = {
  source: string
  sourceHandle?: string
  target: string
}

export type PlanInput = {
  steps: ReadonlyArray<StepLike>
  edges: ReadonlyArray<PlanEdge>
  side: PlanSide
  /** What the order filled at. */
  entry: number
  /** What the order came to, in the quote. */
  value: number
}

type Check = { stepId: string; passed: boolean }

export type PlanLevel = {
  stepId: string
  /** What price means here: a win, a loss, buying more, or a check. */
  kind: 'profit' | 'loss' | 'add' | 'check'
  price: number
  /** Percent from the fill. Up is positive, whatever the side. */
  move: number
  /** How much of the order, 1 being all of it. 0 for a check. */
  share: number
  act: PlanSide
  /** Time after the fill before the step runs. */
  after: number
  checks: ReadonlyArray<Check>
  /** What dragging it changes. */
  edit: { key: string; unit: 'percent' | 'price' | 'distance'; sign: 1 | -1 }
}

/** A step that trades at whatever the price is when its turn comes. */
export type PlanMoment = {
  stepId: string
  act: PlanSide
  share: number
  /** It buys more of what the order bought, instead of closing it. */
  adds: boolean
  after: number
  checks: ReadonlyArray<Check>
}

export type PlanWarning =
  /** Nothing closes the trade when it goes wrong. */
  | { kind: 'none' }
  /** The same, and it keeps adding on the way down. */
  | { kind: 'adds' }
  /** Something does, but only after a while. */
  | { kind: 'timed'; after: number }
  /** The stop closes only a part of what is held. */
  | { kind: 'partial'; covered: number }

/** Wait, look at the price once, and close if it is past a level. */
export type PlanStall = {
  after: number
  level: PlanLevel
  moment: PlanMoment
}

export type PlanRow =
  { kind: 'wait'; after: number; stepId: string | null } | PlanActRow
type PlanActRow = { kind: 'act'; moment: PlanMoment }

export type Plan = {
  levels: Array<PlanLevel>
  moments: Array<PlanMoment>
  /** Steps that run and have no place on a price chart. */
  loose: Array<string>
  /** Money, when every exit on the winning side fills. */
  gain: number | null
  /** Money, when every stop is hit. Negative. */
  loss: number | null
  /** What one unit of risk is there to make. */
  ratio: number | null
  /** The price paid on average once every order that adds has filled. */
  average: number | null
  warning: PlanWarning | null
  stall: PlanStall | null
  /** For a plan without a price in it: what happens, in order. */
  timeline: Array<PlanRow>
}

/** Further from the fill than this and it belongs to another market. */
const FAR = 75

const UNIT_MS: Partial<Record<string, number>> = {
  seconds: 1000,
  minutes: 60_000,
  hours: 3_600_000,
}

const number = (value: unknown, fallback: number) =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback

export function waitMs(data: Record<string, unknown>): number {
  const unit = typeof data.unit === 'string' ? data.unit : 'seconds'
  return number(data.duration, 5) * (UNIT_MS[unit] ?? 1000)
}

/** Every step the order reaches, each after everything that leads to it. */
function inOrder(
  steps: ReadonlyArray<StepLike>,
  edges: ReadonlyArray<PlanEdge>,
): Array<StepLike> {
  const byId = new Map(steps.map((step) => [step.id, step]))
  const start = steps.find((step) => step.type === 'trigger')
  if (!start) return []
  const reached = new Set([start.id])
  for (const id of reached)
    for (const edge of edges)
      if (edge.source === id && byId.has(edge.target)) reached.add(edge.target)
  const live = edges.filter(
    (edge) => reached.has(edge.source) && reached.has(edge.target),
  )
  const waiting = new Map([...reached].map((id) => [id, 0]))
  for (const edge of live)
    waiting.set(edge.target, (waiting.get(edge.target) ?? 0) + 1)
  // Grows while it is walked. What is part of a circle never gets in.
  const order = [...reached].filter((id) => waiting.get(id) === 0)
  for (const id of order)
    for (const edge of live) {
      if (edge.source !== id) continue
      const left = (waiting.get(edge.target) ?? 1) - 1
      waiting.set(edge.target, left)
      if (left === 0) order.push(edge.target)
    }
  return order.flatMap((id) => byId.get(id) ?? [])
}

type Arrival = { after: number; share: number; checks: Array<Check> }

export function readPlan({
  steps,
  edges,
  side,
  entry,
  value,
}: PlanInput): Plan {
  const dir = side === 'buy' ? 1 : -1
  const other: PlanSide = side === 'buy' ? 'sell' : 'buy'
  const units = entry > 0 ? value / entry : 0
  const levels: Array<PlanLevel> = []
  const moments: Array<PlanMoment> = []
  const loose: Array<string> = []
  const arrivals = new Map<string, Arrival>()
  const waits: Array<{ stepId: string; until: number }> = []

  const arrive = (stepId: string, from: Arrival) => {
    const seen = arrivals.get(stepId)
    arrivals.set(
      stepId,
      seen
        ? {
            // It runs once, after the last of the steps that lead to it.
            after: Math.max(seen.after, from.after),
            share: Math.max(seen.share, from.share),
            checks: [...seen.checks, ...from.checks],
          }
        : from,
    )
  }
  const leave = (
    step: StepLike,
    out: Arrival,
    handles?: (handle: string | undefined) => Arrival,
  ) => {
    for (const edge of edges)
      if (edge.source === step.id)
        arrive(edge.target, handles ? handles(edge.sourceHandle) : out)
  }
  const place = (level: PlanLevel) => {
    if (level.price > 0 && Math.abs(level.move) <= FAR) levels.push(level)
    else loose.push(level.stepId)
  }
  const moveOf = (price: number) => (entry > 0 ? (price / entry - 1) * 100 : 0)
  const turn = (word: unknown): PlanSide =>
    word === 'buy' || word === 'sell'
      ? word
      : word === 'opposite'
        ? other
        : side

  for (const step of inOrder(steps, edges)) {
    const here = arrivals.get(step.id) ?? { after: 0, share: 1, checks: [] }
    const { data } = step
    const at = { stepId: step.id, after: here.after, checks: here.checks }

    switch (step.type) {
      case 'trigger':
        leave(step, here)
        break

      case 'wait': {
        const until = here.after + waitMs(data)
        waits.push({ stepId: step.id, until })
        loose.push(step.id)
        leave(step, { ...here, after: until })
        break
      }

      case 'split':
        loose.push(step.id)
        leave(step, here)
        break

      case 'condition': {
        const type = data.conditionType
        const set = number(data.value, 0)
        const percent = type === 'percent-change'
        const price = percent ? entry * (1 + set / 100) : set
        place({
          ...at,
          kind: 'check',
          price,
          move: percent ? set : moveOf(price),
          share: 0,
          act: other,
          edit: {
            key: 'value',
            unit: percent ? 'percent' : 'price',
            sign: 1,
          },
        })
        leave(step, here, (handle) => ({
          ...here,
          checks: [
            ...here.checks,
            { stepId: step.id, passed: handle !== 'fail' },
          ],
        }))
        break
      }

      case 'take-profit':
      case 'stop-loss': {
        const wins = step.type === 'take-profit'
        const sign = (wins ? dir : -dir) as 1 | -1
        const set = number(data.triggerValue, wins ? 5 : 3)
        const percent = data.triggerMode !== 'absolute'
        const price = percent ? entry * (1 + (sign * set) / 100) : set
        place({
          ...at,
          kind: wins ? 'profit' : 'loss',
          price,
          move: percent ? sign * set : moveOf(price),
          share: (here.share * number(data.sizePercent, 100)) / 100,
          act: other,
          edit: {
            key: 'triggerValue',
            unit: percent ? 'percent' : 'price',
            sign: percent ? sign : 1,
          },
        })
        leave(step, here)
        break
      }

      case 'market-order':
      case 'limit-order': {
        const act = turn(data.side)
        const adds = act === side
        const size = number(data.size, 100)
        const share =
          data.sizeMode === 'absolute'
            ? units > 0
              ? size / units
              : 0
            : (here.share * size) / 100
        const moment: PlanMoment = { ...at, act, share, adds }
        if (step.type === 'market-order') {
          moments.push(moment)
          loose.push(step.id)
          leave(step, { ...here, share })
          break
        }
        const mode = data.priceMode ?? 'offset-percent'
        const set = number(data.priceValue, 0)
        // Measured from the price when its turn comes, which after a wait is
        // not the price of the fill.
        if (mode !== 'absolute' && here.after > 0) {
          moments.push(moment)
          loose.push(step.id)
          leave(step, here)
          break
        }
        const price =
          mode === 'absolute'
            ? set
            : mode === 'offset-percent'
              ? entry * (1 + set / 100)
              : entry + set
        place({
          ...at,
          kind: adds ? 'add' : dir * (price - entry) >= 0 ? 'profit' : 'loss',
          price,
          move: mode === 'offset-percent' ? set : moveOf(price),
          share,
          act,
          edit: {
            key: 'priceValue',
            unit:
              mode === 'absolute'
                ? 'price'
                : mode === 'offset-percent'
                  ? 'percent'
                  : 'distance',
            sign: 1,
          },
        })
        // It rests, so what follows still counts on the size before it.
        leave(step, here)
        break
      }

      default:
        loose.push(step.id)
        leave(step, here)
    }
  }

  const typeOf = new Map(steps.map((step) => [step.id, step.type]))
  const sure = levels.filter((level) => level.checks.length === 0)
  const nearest = (a: PlanLevel, b: PlanLevel) =>
    Math.abs(a.move) - Math.abs(b.move)
  /** The exits one side of the fill, nearest first, until nothing is left. */
  const total = (kind: 'profit' | 'loss'): number | null => {
    let left = 1
    let money = 0
    const exits = sure.filter((level) => level.kind === kind).sort(nearest)
    for (const level of exits) {
      const closes = Math.min(left, level.share)
      money += (closes * value * dir * level.move) / 100
      left -= closes
    }
    return exits.length > 0 ? money : null
  }
  const gain = total('profit')
  const loss = total('loss')

  const adding = sure.filter((level) => level.kind === 'add')
  const added = adding.reduce((sum, level) => sum + level.share, 0)
  const paid = adding.reduce((sum, level) => sum + level.share * level.price, 0)

  const stall = findStall(levels, moments, dir)
  return {
    levels,
    moments,
    loose: stall
      ? loose.filter(
          (id) =>
            id !== stall.moment.stepId &&
            !(typeOf.get(id) === 'wait' && waits.length === 1),
        )
      : loose,
    gain,
    loss,
    ratio:
      gain !== null && loss !== null && gain > 0 && loss < 0
        ? gain / -loss
        : null,
    average: added > 0 ? (entry + paid) / (1 + added) : null,
    warning: warn({ sure, moments, typeOf, added, stall }),
    stall,
    timeline: timeline(moments, waits),
  }
}

/** The one shape a check has a drawing for: wait, look once, close. */
function findStall(
  levels: Array<PlanLevel>,
  moments: Array<PlanMoment>,
  dir: 1 | -1,
): PlanStall | null {
  for (const moment of moments) {
    if (moment.adds || moment.checks.length !== 1) continue
    const [check] = moment.checks
    const level = levels.find((one) => one.stepId === check.stepId)
    if (level && check.passed && level.after > 0 && dir * level.move < 0)
      return { after: level.after, level, moment }
  }
  return null
}

function warn({
  sure,
  moments,
  typeOf,
  added,
  stall,
}: {
  sure: Array<PlanLevel>
  moments: Array<PlanMoment>
  typeOf: Map<string, string>
  added: number
  stall: PlanStall | null
}): PlanWarning | null {
  const later = moments.filter((moment) => moment.checks.length === 0)
  const held =
    1 +
    added +
    later.reduce((sum, moment) => sum + (moment.adds ? moment.share : 0), 0)
  const stops = sure.filter((level) => typeOf.get(level.stepId) === 'stop-loss')
  const closes = later.filter((moment) => !moment.adds)
  const shareOf = (list: Array<{ share: number }>) =>
    list.reduce((sum, one) => sum + one.share, 0)

  // Closed again the moment it opened: nothing is left to protect.
  if (shareOf(closes.filter((one) => one.after === 0)) >= held) return null
  if (stops.length > 0) {
    const covered = shareOf(stops) / held
    if (covered < 0.995) return { kind: 'partial', covered }
    const first = Math.min(...stops.map((stop) => stop.after))
    return first > 0 ? { kind: 'timed', after: first } : null
  }
  if (closes.length > 0)
    return {
      kind: 'timed',
      after: Math.max(...closes.map((one) => one.after)),
    }
  if (stall) return null
  return added > 0 ? { kind: 'adds' } : { kind: 'none' }
}

function timeline(
  moments: Array<PlanMoment>,
  waits: Array<{ stepId: string; until: number }>,
): Array<PlanRow> {
  const rows: Array<PlanRow> = []
  let now = 0
  const until = (at: number) => {
    if (at <= now) return
    const ends = waits.filter((wait) => wait.until === at)
    // One wait fills the gap by itself: then the block can be dragged.
    const alone = ends.length === 1 && now === 0 ? ends[0].stepId : null
    rows.push({ kind: 'wait', after: at - now, stepId: alone })
    now = at
  }
  for (const moment of [...moments].sort((a, b) => a.after - b.after)) {
    until(moment.after)
    rows.push({ kind: 'act', moment })
  }
  until(Math.max(0, ...waits.map((wait) => wait.until)))
  return rows
}
