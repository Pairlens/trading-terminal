// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The same things in two places, on this device and in the account, brought
 * together one by one. Plain functions, no storage and no network.
 *
 * A thing that is only on one side is a riddle: was it made here, or deleted
 * there? What answers it is what both sides held the last time they were
 * compared (`Seen`). Without that a merge can only guess, and a wrong guess
 * brings back what somebody deleted, or deletes what they have just made.
 */
import { printOf } from '@/lib/value-print'

/** Things by name. A name that is not there is a thing that does not exist. */
export type Items = Record<string, unknown>

/**
 * What each thing looked like the last time, as a print of it. Two prints
 * where the sides were left apart on purpose: here first, then there.
 */
export type Seen = Record<string, string | [here: string, there: string]>

/**
 * What to do with a thing that changed on both sides. `apart` leaves each side
 * as it is until one of them changes again.
 */
export type Verdict = 'here' | 'there' | 'apart' | { both: unknown }

export type Sides = {
  here: Items
  there: Items
  seen: Seen
  /** Only asked when both sides have the thing and both have changed it. */
  decide: (name: string, here: unknown, there: unknown) => Verdict
  /** What counts as a change. Without one, any difference does. */
  print?: (name: string, value: unknown) => string
}

export type Together = {
  /** What changes on this device. `undefined` is a deletion. */
  forHere: Items
  /** What the account should hold, or null when it holds that already. */
  forThere: Items | null
  /** To remember once `forHere` is written, whatever becomes of the rest. */
  seenHere: Seen
  /** To remember once the account has `forThere` as well. */
  seenBoth: Seen
  /** What this device had changed itself and lost to the account's copy. */
  lost: Items
}

export function bringTogether(sides: Sides): Together {
  const { here, there, seen, decide } = sides
  const print = sides.print ?? ((_: string, value: unknown) => printOf(value))
  const printed = (name: string, value: unknown): string | null =>
    value === undefined ? null : print(name, value)

  const forHere: Items = {}
  const lost: Items = {}
  const account: Items = { ...there }
  let send = false
  const seenHere: Seen = {}
  const seenBoth: Seen = {}

  const names = new Set([
    ...Object.keys(here),
    ...Object.keys(there),
    ...Object.keys(seen),
  ])
  for (const name of names) {
    const mine = here[name]
    const theirs = there[name]
    const minePrint = printed(name, mine)
    const theirsPrint = printed(name, theirs)
    if (minePrint === theirsPrint) {
      if (minePrint !== null) seenHere[name] = seenBoth[name] = minePrint
      continue
    }

    const before = seen[name] as Seen[string] | undefined
    const [hereBefore, thereBefore] =
      before === undefined
        ? [null, null]
        : typeof before === 'string'
          ? [before, before]
          : before
    const changedHere = minePrint !== hereBefore
    const changedThere = theirsPrint !== thereBefore

    let verdict: Verdict
    if (!changedHere) verdict = changedThere ? 'there' : 'apart'
    else if (!changedThere) verdict = 'here'
    // Changed on one side and deleted on the other: the work stays.
    else if (mine === undefined) verdict = 'there'
    else if (theirs === undefined) verdict = 'here'
    else verdict = decide(name, mine, theirs)

    if (verdict === 'there') {
      forHere[name] = theirs
      if (theirsPrint !== null) {
        seenHere[name] = seenBoth[name] = theirsPrint
      }
      if (changedHere && mine !== undefined) lost[name] = mine
    } else if (verdict === 'here') {
      send = true
      if (mine === undefined) delete account[name]
      else account[name] = mine
      // Not sent yet: as long as it is not, this is still a change made here.
      if (before !== undefined) seenHere[name] = before
      if (minePrint !== null) seenBoth[name] = minePrint
    } else if (verdict === 'apart') {
      // Never one missing here: a side without the thing has not changed it,
      // and then the other one has.
      const apart: Seen[string] = [minePrint ?? '', theirsPrint ?? '']
      seenHere[name] = seenBoth[name] = apart
    } else {
      const { both } = verdict
      const bothPrint = print(name, both)
      if (bothPrint !== minePrint) forHere[name] = both
      if (bothPrint !== theirsPrint) {
        send = true
        account[name] = both
      }
      if (theirsPrint !== null) seenHere[name] = theirsPrint
      seenBoth[name] = bothPrint
    }
  }

  return { forHere, forThere: send ? account : null, seenHere, seenBoth, lost }
}
