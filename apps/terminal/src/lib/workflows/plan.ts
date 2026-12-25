// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A workflow read as a plan: which prices it acts at, when, and what that
 * comes to for an order of a given size.
 *
 * It answers with what the engine does (`packages/workflow-engine`), not with
 * what the picture suggests. The ticket only brings a side and an amount: it
 * buys nothing until a step does. An exit closes its part of what the market
 * order before it bought, measured from what that paid, and follows its side.
 * A limit order rests, so nothing after it can count on it. A limit order set
 * by percent is measured from the price at the moment the step runs, and a
 * step behind a check only counts when nothing else has to be true for it to
 * happen.
 *
 * Money is for what the plan itself trades, before fees.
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
  /** The side and the amount (in the quote) typed in the ticket. */
  side: PlanSide
  value: number
  /** The price when the plan starts. */
  entry: number
}

type Check = { stepId: string; passed: boolean }

/** An order that opens the trade, or makes it larger. */
export type PlanEntry = {
  stepId: string
  side: PlanSide
  /** How much of the ticket, 1 being all of it. */
  share: number
  /** What it pays. Null when it is not known yet: it runs after a wait. */
  price: number | null
  /** A limit order: it waits for its price and may never fill. */
  rests: boolean
  after: number
  checks: ReadonlyArray<Check>
}

export type PlanLevel = {
  stepId: string
  /** What price means here: a win, a loss, buying more, or a check. */
  kind: 'profit' | 'loss' | 'add' | 'check'
  price: number
  /** Percent from the price at the start. Up is positive, whatever the side. */
  move: number
  /** How much of the ticket, 1 being all of it. 0 for a check. */
  share: number
  act: PlanSide
  /** Time after the start before the step runs. */
  after: number
  checks: ReadonlyArray<Check>
  /** The order it closes. Null for an order of its own, and for a check. */
  closes: PlanEntry | null
  /** What dragging it changes. */
  edit: { key: string; unit: 'percent' | 'price' | 'distance'; sign: 1 | -1 }
}

/** A step that trades at whatever the price is when its turn comes. */
export type PlanMoment = {
  stepId: string
  act: PlanSide
  share: number
  /** It opens the trade or adds to it, instead of closing it. */
  adds: boolean
  after: number
  checks: ReadonlyArray<Check>
}

export type PlanWarning =
  /** It closes a trade that nothing opens. */
  | { kind: 'entry' }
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
  /** Every order that opens the trade or adds to it, in the order they run. */
  entries: Array<PlanEntry>
  /** What it buys (or sells) the moment it starts. */
  opening: { stepId: string; side: PlanSide; share: number } | null
  /** Steps that close something when nothing was bought before them. */
  missing: Array<string>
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

/** Further from the price than this and it belongs to another market. */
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

type Arrival = {
  after: number
  checks: Array<Check>
  /** What an order set in percent takes its part of. */
  share: number
  /** The market order whose trade an exit here would close. */
  open: PlanEntry | null
}

const opposite = (side: PlanSide): PlanSide => (side === 'buy' ? 'sell' : 'buy')
const signOf = (side: PlanSide) => (side === 'buy' ? 1 : -1)

export function readPlan({
  steps,
  edges,
  side,
  entry,
  value,
}: PlanInput): Plan {
  const units = entry > 0 ? value / entry : 0
  const entries: Array<PlanEntry> = []
  const missing: Array<string> = []
  const levels: Array<PlanLevel> = []
  const moments: Array<PlanMoment> = []
  const loose: Array<string> = []
  const arrivals = new Map<string, Arrival>()
  const waits: Array<{ stepId: string; until: number }> = []

  const arrive = (stepId: string, from: Arrival) => {
    const seen = arrivals.get(stepId)
    if (!seen) {
      arrivals.set(stepId, from)
      return
    }
    // It runs once, after the last of the steps that lead to it.
    const most = seen.share >= from.share ? seen : from
    arrivals.set(stepId, {
      after: Math.max(seen.after, from.after),
      checks: [...seen.checks, ...from.checks],
      share: most.share,
      open: most.open ?? seen.open ?? from.open,
    })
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
    const near = level.price > 0 && Math.abs(level.move) <= FAR
    if (near) levels.push(level)
    else loose.push(level.stepId)
    return near
  }
  const moveOf = (price: number) => (entry > 0 ? (price / entry - 1) * 100 : 0)
  /** What a percent is measured from: what was paid, or the price at the start. */
  const base = (open: PlanEntry | null) => (open ? open.price : entry)

  for (const step of inOrder(steps, edges)) {
    const here: Arrival = arrivals.get(step.id) ?? {
      after: 0,
      checks: [],
      share: 1,
      open: null,
    }
    const { data } = step
    const { open } = here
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
        const from = base(open)
        if (percent && from === null) loose.push(step.id)
        else {
          const price = percent ? (from ?? 0) * (1 + set / 100) : set
          place({
            ...at,
            kind: 'check',
            price,
            move: percent && from === entry ? set : moveOf(price),
            share: 0,
            act: opposite(open?.side ?? side),
            closes: null,
            edit: {
              key: 'value',
              unit: percent ? 'percent' : 'price',
              sign: 1,
            },
          })
        }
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
        if (!open) missing.push(step.id)
        const wins = step.type === 'take-profit'
        const holds = open?.side ?? side
        const sign = (wins ? signOf(holds) : -signOf(holds)) as 1 | -1
        const set = number(data.triggerValue, wins ? 5 : 3)
        const percent = data.triggerMode !== 'absolute'
        const from = base(open)
        if (percent && from === null) loose.push(step.id)
        else {
          const price = percent ? (from ?? 0) * (1 + (sign * set) / 100) : set
          place({
            ...at,
            kind: wins ? 'profit' : 'loss',
            price,
            move: percent && from === entry ? sign * set : moveOf(price),
            share: (here.share * number(data.sizePercent, 100)) / 100,
            act: opposite(holds),
            closes: open,
            edit: {
              key: 'triggerValue',
              unit: percent ? 'percent' : 'price',
              sign: percent ? sign : 1,
            },
          })
        }
        leave(step, here)
        break
      }

      case 'market-order':
      case 'limit-order': {
        const act =
          data.side === 'buy' || data.side === 'sell'
            ? data.side
            : data.side === 'opposite'
              ? opposite(side)
              : side
        // Against what is open it closes, however it was told to.
        const adds = open ? act === open.side : data.side !== 'opposite'
        if (!adds && !open) missing.push(step.id)
        const size = number(data.size, 100)
        const share =
          data.sizeMode === 'absolute'
            ? units > 0
              ? size / units
              : 0
            : (here.share * size) / 100
        const moment: PlanMoment = { ...at, act, share, adds }

        if (step.type === 'market-order') {
          const now = here.after === 0
          const bought: PlanEntry = {
            ...at,
            side: act,
            share,
            price: now ? entry : null,
            rests: false,
          }
          if (adds) entries.push(bought)
          // What it does the moment it starts is where the drawing starts.
          if (!adds || !now || here.checks.length > 0) {
            moments.push(moment)
            loose.push(step.id)
          }
          // One that closes hands on what it was given, like any other exit.
          leave(step, adds ? { ...here, share, open: bought } : here)
          break
        }

        const mode = data.priceMode ?? 'offset-percent'
        const set = number(data.priceValue, 0)
        const rests: PlanEntry = {
          ...at,
          side: act,
          share,
          price: null,
          rests: true,
        }
        // Measured from the price when its turn comes, which after a wait is
        // not the price at the start.
        if (mode !== 'absolute' && here.after > 0) {
          if (adds) entries.push(rests)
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
        const paid = open?.price ?? entry
        const drawn = place({
          ...at,
          kind: adds
            ? 'add'
            : -signOf(act) * (price - paid) >= 0
              ? 'profit'
              : 'loss',
          price,
          move: mode === 'offset-percent' ? set : moveOf(price),
          share,
          act,
          closes: adds ? null : open,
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
        if (adds) entries.push({ ...rests, price: drawn ? price : null })
        // It rests, so what follows still counts on what came before it.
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
  /** The exits one side of the price, nearest first, until nothing is left. */
  const total = (kind: 'profit' | 'loss'): number | null => {
    const left = new Map(entries.map((one) => [one.stepId, one.share]))
    let money = 0
    let any = false
    const exits = sure
      .filter((level) => level.kind === kind)
      .sort((a, b) => Math.abs(a.move) - Math.abs(b.move))
    for (const { closes, share, price } of exits) {
      if (!closes?.price) continue
      any = true
      const part = Math.min(left.get(closes.stepId) ?? 0, share)
      money += part * value * signOf(closes.side) * (price / closes.price - 1)
      left.set(closes.stepId, (left.get(closes.stepId) ?? 0) - part)
    }
    return any ? money : null
  }
  const gain = total('profit')
  const loss = total('loss')

  const first = entries.find(
    (one) => !one.rests && one.after === 0 && one.checks.length === 0,
  )
  const opening = first
    ? {
        stepId: first.stepId,
        side: first.side,
        share: sum(
          entries.filter(
            (one) =>
              !one.rests &&
              one.after === 0 &&
              one.checks.length === 0 &&
              one.side === first.side,
          ),
        ),
      }
    : null
  const stall = findStall(
    levels,
    moments.filter((moment) => !missing.includes(moment.stepId)),
  )
  return {
    entries,
    opening,
    missing,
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
    average: averageOf(entries),
    warning:
      missing.length > 0
        ? { kind: 'entry' }
        : warn({ entries, levels, moments, typeOf, stall }),
    stall,
    timeline: timeline(moments, waits),
  }
}

const sum = (list: ReadonlyArray<{ share: number }>) =>
  list.reduce((all, one) => all + one.share, 0)

/** Paid on average when every order that waits has filled too. */
function averageOf(entries: Array<PlanEntry>): number | null {
  const sure = entries.filter((one) => one.checks.length === 0 && one.price)
  const list = sure.filter((one) => one.side === sure[0].side)
  if (list.length < 2 || !list.some((one) => one.rests)) return null
  // Each spends its part of the amount, so the cheaper one gets more for it.
  const got = list.reduce((all, one) => all + one.share / (one.price ?? 1), 0)
  return got > 0 ? sum(list) / got : null
}

/** The one shape a check has a drawing for: wait, look once, close. */
function findStall(
  levels: Array<PlanLevel>,
  moments: Array<PlanMoment>,
): PlanStall | null {
  for (const moment of moments) {
    if (moment.adds || moment.checks.length !== 1) continue
    const [check] = moment.checks
    const level = levels.find((one) => one.stepId === check.stepId)
    const loses = -signOf(moment.act) * (level?.move ?? 0) < 0
    if (level && check.passed && level.after > 0 && loses)
      return { after: level.after, level, moment }
  }
  return null
}

function warn({
  entries,
  levels,
  moments,
  typeOf,
  stall,
}: {
  entries: Array<PlanEntry>
  levels: Array<PlanLevel>
  moments: Array<PlanMoment>
  typeOf: Map<string, string>
  stall: PlanStall | null
}): PlanWarning | null {
  if (entries.length === 0) return null
  // When it only buys behind a check, it is read as if the check held.
  const all = entries.every((one) => one.checks.length > 0)
  const counts = (one: { checks: ReadonlyArray<Check> }) =>
    all || one.checks.length === 0
  const opens = entries.filter(counts)
  const held = sum(opens)
  const start = Math.min(...opens.map((one) => one.after))
  const stops = levels.filter(
    (level) => counts(level) && typeOf.get(level.stepId) === 'stop-loss',
  )
  const closes = moments.filter((moment) => counts(moment) && !moment.adds)

  // Closed again the moment it opened: nothing is left to protect.
  if (sum(closes.filter((one) => one.after <= start)) >= held) return null
  if (stops.length > 0) {
    const covered = sum(stops) / held
    if (covered < 0.995) return { kind: 'partial', covered }
    const late = Math.min(...stops.map((stop) => stop.after)) - start
    return late > 0 ? { kind: 'timed', after: late } : null
  }
  if (closes.length > 0)
    return {
      kind: 'timed',
      after: Math.max(...closes.map((one) => one.after)) - start,
    }
  if (stall) return null
  return opens.some((one) => one.rests) ? { kind: 'adds' } : { kind: 'none' }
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
