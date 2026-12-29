// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// What a page under /compare is made of. Each of the other products has a file of
// its own next to this one, and ComparePage.astro draws all of them.
//
// The rules, held by __tests__/pages.test.ts:
// - Everything about the other product comes from its own pages, read on `checked`
//   and named in `sources`. Prices change: read them again before moving the day.
// - It says where the other one is better, in its own section and line by line.
// - The name of the other product, never its logo (docs/look.md, "Never").
import type { Field } from '@pairlens/design-system/classes'

/** Whose side of a line does more. `even` when neither does. */
export type Side = 'us' | 'them' | 'even'

export interface Line {
  about: string
  us: string
  them: string
  better: Side
}

export interface Fact {
  name: string
  text: string
}

export interface Plan {
  name: string
  /** A month, paid by the month. */
  month: number
  /** A month, when a year is paid at once. */
  yearly: number
}

export interface Need {
  id: string
  /** What is being picked: "Charts on one screen". */
  name: string
  /** What can be asked for, and the first plan that has it. The plans are in the
   * order of their prices. */
  picks: ReadonlyArray<{ label: string; plan: number }>
  /** What is picked when the page opens. */
  first: number
}

/** What it costs when there are plans to choose from. */
export interface PlanCost {
  kind: 'plans'
  /** The money the plans are priced in. */
  currency: Currency
  plans: ReadonlyArray<Plan>
  needs: ReadonlyArray<Need>
  /** What the free plan leaves out, under its zero: "With ads." */
  free: string
  /** What our zero does not say by itself. */
  ours: string
}

/** What it costs when every trade costs something. */
export interface FeeCost {
  kind: 'fee'
  /** Their share of a trade: 0.01 is 1%. */
  rate: number
  /** Dollars traded in a month, to choose from. */
  amounts: ReadonlyArray<number>
  first: number
  theirs: string
  ours: string
}

export type Cost = PlanCost | FeeCost
export type Currency = '$' | '€'

export interface Film {
  name: string
  label: string
}

export interface Comparison {
  slug: string
  name: string
  on: Field
  /** The colours of the sections below, from the price down. */
  hues: { cost?: Field; ours: Field; both?: Field }
  title: string
  description: string
  ask: string
  /** Two sentences, one about each: "Pairlens for crypto. TradingView for forex."
   * Many people read only the large words, so every large answer says who it is
   * about: without its question it still has to make sense. */
  answer: string
  /** What each of the two is, in two sentences that make sense on their own:
   * this is what a search engine or an assistant reads out. */
  lead: string
  /** What it is and what it costs, for the page with all of them. */
  short: string
  pick: { us: ReadonlyArray<string>; them: ReadonlyArray<string> }
  /** Left out when both of the two are free. */
  cost?: Cost
  lines: {
    groups: ReadonlyArray<{ name: string; lines: ReadonlyArray<Line> }>
  }
  theirs: { answer: string; facts: ReadonlyArray<Fact> }
  ours: { answer: string; facts: ReadonlyArray<Fact>; film: Film }
  both?: { answer: string; text: string; film: Film }
  faq: ReadonlyArray<{ question: string; answer: string }>
  sources: ReadonlyArray<{ label: string; href: string }>
  /** The day everything about the other product was read, as 2026-12-29. */
  checked: string
}

/** `$29.95`, `$1,199.40`, `€0`. */
export function money(amount: number, currency: Currency = '$'): string {
  const cents = Math.round(amount * 100)
  const whole = currency + Math.floor(cents / 100).toLocaleString('en-US')
  return cents % 100
    ? `${whole}.${String(cents % 100).padStart(2, '0')}`
    : whole
}

/** The cheapest plan that has everything that was picked. */
export function planFor(cost: PlanCost, picked: ReadonlyArray<number>): Plan {
  const at = cost.needs.map(({ picks }, need) => picks[picked[need]].plan)
  return cost.plans[Math.max(0, ...at)]
}

/** "Pairlens for crypto. TradingView for forex." in its two sentences, so each
 * begins on a line of its own. */
export function halves(answer: string): Array<string> {
  return answer.split(/(?<=\.) /)
}

/** 2026-12-29 -> 29 December 2026 */
export function dayInWords(day: string): string {
  return new Date(`${day}T12:00:00Z`).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  })
}
