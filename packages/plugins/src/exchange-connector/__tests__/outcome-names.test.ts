// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** Keys made of words, and how each finds its number again. */
import { describe, expect, it } from 'bun:test'
import { createOutcomeNames, keyOfName, searchesFor } from '../outcome-names'
import type { Named, NamesStorage } from '../outcome-names'
import type {
  Market,
  PredictionEvent,
} from '@pairlens/fast-exchange-connectors'

const NAMES = [
  'fed-decision-in-january/no-change-in-fed-interest-rates/Yes',
  'will-bitcoin-reach-1-million-by-2030/will-bitcoin-reach-1-million-by-2030/No',
  'bitcoin-up-or-down-december-30-2026-11am-et/bitcoin-up-or-down-december-30-2026-11am-et/Up',
  'nba-lal-bos-2026-12-30/nba-lal-bos-2026-12-30-spread-home-4pt5/Celtics',
  'nba-lal-bos-2026-12-30/nba-lal-bos-2026-12-30-total-220pt5/Over',
  'presidential-election-winner-2028/will-the-republican-party-win/Yes',
  // Nothing of the question is left, or nothing of the event.
  'presidential-election-winner-2028/will-it-be/Yes',
  'who-will-it-be/will-x-win/No',
  'ligue-1-winner/will-as-saint-étienne-win/AS Saint-Étienne',
  'cs2-g2-navi/cs2-g2-navi-map-1/G2 Esports',
  'dota/dota-map-2/-- Team --',
  'x/y/中国',
]

/**
 * What they are saved under, in watchlists and on boards. Up to 0.15.0 ccxt made
 * them, and these were its answers.
 */
const SAVED = [
  'FED-DECISION-JANUARY-NO-CHANGE-FED-RATES-YES',
  'BITCOIN-REACH-1-M-2030-NO',
  'BITCOIN-UP-DOWN-DECEMBER-30-2026-11AM-ET-UP',
  'NBA-LAL-BOS-2026-12-30-NBA-LAL-BOS-2026-12-30-SPREAD-HOME-4PT5-CELTICS',
  'NBA-LAL-BOS-2026-12-30-NBA-LAL-BOS-2026-12-30-TOTAL-220PT5-OVER',
  'PRESIDENTIAL-ELECTION-WINNER-2028-GOP-WIN-YES',
  'PRESIDENTIAL-ELECTION-WINNER-2028-IT-YES',
  'IT-X-WIN-NO',
  'LIGUE-1-WINNER-SAINT-TIENNE-WIN-AS-SAINT-TIENNE',
  'CS2-G2-NAVI-CS2-G2-NAVI-MAP-1-G2-ESPORTS',
  'DOTA-DOTA-MAP-2-TEAM',
  'X-Y-中国',
]

describe('the words of a key', () => {
  it('are those that people have saved', () => {
    expect(NAMES.map(keyOfName)).toEqual(SAVED)
  })

  it('leave out what says nothing, and never a word of the answer', () => {
    expect(NAMES.slice(0, 3).map(keyOfName)).toEqual([
      'FED-DECISION-JANUARY-NO-CHANGE-FED-RATES-YES',
      'BITCOIN-REACH-1-M-2030-NO',
      'BITCOIN-UP-DOWN-DECEMBER-30-2026-11AM-ET-UP',
    ])
    expect(keyOfName('a-game/a-game/Up or Down')).toBe('GAME-UP-OR-DOWN')
  })

  it('are searched for with the first ones, which are of a title', () => {
    expect(searchesFor('FED-DECISION-JANUARY-2027-NO-CHANGE-YES')).toEqual([
      'fed decision',
      'fed decision january',
      'fed decision january no',
      'fed decision january no change yes',
    ])
    expect(searchesFor('2028-1')).toEqual([])
  })
})

const HOLD: Named = {
  id: '7001',
  name: 'fed-decision-in-january/no-change-in-fed-interest-rates/Yes',
}
const KEY = 'FED-DECISION-JANUARY-NO-CHANGE-FED-RATES-YES'
/** Another question that comes out in the same words. */
const TWIN: Named = {
  id: '7999123456',
  name: 'fed-decision-in-january/a-no-change-in-the-fed-interest-rates/Yes',
}

const PLACE = 'pairlens:prediction-names:polymarket'
const OLD_PLACE = 'pairlens:prediction-outcomes:polymarket'

const memory = (kept: Record<string, string> = {}) => ({
  kept,
  getItem: (key: string) => kept[key] ?? null,
  setItem: (key: string, value: string) => void (kept[key] = value),
})

const eventWith = (...outcomes: Array<Named>) =>
  ({ markets: [{ outcomes }] }) as unknown as PredictionEvent

function names({
  storage = null,
  at = {},
  found = {},
  listed = [],
}: {
  storage?: NamesStorage | null
  /** What is at an address, and what a search finds. */
  at?: Record<string, Array<Named>>
  found?: Record<string, Array<Named>>
  listed?: Array<Named>
} = {}) {
  const asked: Array<string> = []
  const answer = (there: Array<Named> | undefined) =>
    there ? [eventWith(...there)] : []
  return {
    asked,
    ...createOutcomeNames({
      marketId: 'polymarket',
      storage,
      search: async (text) => {
        asked.push(`search ${text}`)
        return answer(found[text])
      },
      open: async (address) => {
        asked.push(`open ${address}`)
        return answer(at[address])
      },
      lookUp: async (id) => {
        asked.push(`look up ${id}`)
        const there = listed.find((each) => each.id === id)
        return there ? ({ id, base: there.name } as Market) : null
      },
    }),
  }
}

describe('a key', () => {
  it('finds its number again without asking', async () => {
    const { keyOf, idOf, asked } = names()
    expect(keyOf(HOLD)).toBe(KEY)
    expect(await idOf(KEY)).toBe(HOLD.id)
    // As somebody types it, or as a link has it.
    expect(await idOf(` ${KEY.toLowerCase().replaceAll('-', '_')} `)).toBe(
      HOLD.id,
    )
    expect(asked).toEqual([])
  })

  it('that is a number already stays one', async () => {
    const { idOf, asked } = names()
    expect(await idOf('7001')).toBe('7001')
    expect(asked).toEqual([])
  })

  it('stays when its exchange gives the answer another number', async () => {
    const { keyOf, idOf } = names()
    keyOf(HOLD)
    expect(keyOf({ ...HOLD, id: '8001' })).toBe(KEY)
    expect(await idOf(KEY)).toBe('8001')
  })

  it('is never that of two answers', async () => {
    const { keyOf, idOf } = names()
    expect([keyOf(HOLD), keyOf(TWIN), keyOf(HOLD)]).toEqual([
      KEY,
      `${KEY}-123456`,
      KEY,
    ])
    expect(await idOf(`${KEY}-123456`)).toBe(TWIN.id)
    expect(await idOf(KEY)).toBe(HOLD.id)
  })
})

describe('a key this device has never seen', () => {
  it('is an address when it is about one thing only', async () => {
    const GAME: Named = {
      id: '42',
      name: 'nba-lal-bos-2026-12-30/nba-lal-bos-2026-12-30/Celtics',
    }
    const { idOf, asked } = names({ at: { 'nba-lal-bos-2026-12-30': [GAME] } })
    expect(await idOf('NBA-LAL-BOS-2026-12-30-CELTICS')).toBe('42')
    expect(asked).toHaveLength(1)
  })

  it('is searched for with more and more of its words, and asked once', async () => {
    const { idOf, asked } = names({ found: { 'fed decision january': [HOLD] } })
    const both = await Promise.all([idOf(KEY), idOf(KEY)])
    expect(both).toEqual([HOLD.id, HOLD.id])
    expect(await idOf(KEY)).toBe(HOLD.id)
    expect(asked).toEqual([
      'open fed-decision-january-no-change-fed-rates',
      'search fed decision',
      'search fed decision january',
    ])
  })

  it('is not guessed when it is that of two answers', async () => {
    const { idOf } = names({ found: { 'fed decision': [HOLD, TWIN] } })
    expect(await idOf(KEY)).toBeNull()
    const again = names({ found: { 'fed decision': [HOLD, TWIN] } })
    expect(await again.idOf(`${KEY}-123456`)).toBe(TWIN.id)
  })

  it('that nobody has is not searched for again right away', async () => {
    const { idOf, asked } = names()
    expect(await idOf(KEY)).toBeNull()
    const once = asked.length
    expect(await idOf(KEY)).toBeNull()
    expect(asked).toHaveLength(once)
  })

  it('is searched for again when nobody answered', async () => {
    let isBroken = true
    const { idOf } = createOutcomeNames({
      marketId: 'polymarket',
      storage: null,
      search: async () => [],
      open: async () => {
        if (isBroken) throw new Error('nobody answered')
        return [eventWith(HOLD)]
      },
      lookUp: async () => null,
    })
    expect(
      await Promise.resolve(idOf(KEY)).catch(({ message }: Error) => message),
    ).toBe('nobody answered')
    isBroken = false
    expect(await idOf(KEY)).toBe(HOLD.id)
  })
})

describe('what a device keeps', () => {
  it('is what somebody opened, and not all that was on a list', async () => {
    const storage = memory()
    const { keyOf, idOf } = names({ storage })
    keyOf(HOLD)
    keyOf(TWIN)
    expect(storage.kept).toEqual({})
    await idOf(KEY)
    expect(JSON.parse(storage.kept[PLACE])).toEqual({ [KEY]: HOLD })

    const later = names({ storage, listed: [HOLD] })
    expect(await later.idOf(KEY)).toBe(HOLD.id)
    // Its exchange may have given it another number since, so once.
    expect(await later.idOf(KEY)).toBe(HOLD.id)
    expect(later.asked).toEqual([`look up ${HOLD.id}`])
    // The other one still cannot take its key.
    expect(later.keyOf(TWIN)).toBe(`${KEY}-123456`)
  })

  it('is searched for again when its number leads nowhere', async () => {
    const dead = { ...HOLD, id: '9999' }
    const storage = memory({ [PLACE]: JSON.stringify({ [KEY]: dead }) })
    const { idOf } = names({ storage, found: { 'fed decision': [HOLD] } })
    expect(await idOf(KEY)).toBe(HOLD.id)
    expect(JSON.parse(storage.kept[PLACE])).toEqual({ [KEY]: HOLD })
  })

  it('is as good as it was when nobody answers', async () => {
    const { idOf } = createOutcomeNames({
      marketId: 'polymarket',
      storage: memory({ [PLACE]: JSON.stringify({ [KEY]: HOLD }) }),
      search: async () => [],
      open: async () => [],
      lookUp: async () => {
        throw new Error('no network')
      },
    })
    expect(await idOf(KEY)).toBe(HOLD.id)
  })

  it('is what every window opened', async () => {
    const storage = memory()
    const [one, other] = [names({ storage }), names({ storage })]
    const GAME: Named = { id: '42', name: 'a-game/a-game/Reds' }
    one.keyOf(HOLD)
    other.keyOf(GAME)
    await one.idOf(KEY)
    await other.idOf('GAME-REDS')
    expect(Object.keys(JSON.parse(storage.kept[PLACE]))).toEqual([
      KEY,
      'GAME-REDS',
    ])
  })

  it('counts from the versions up to 0.15.0 too, once it was looked up', async () => {
    const old = () => memory({ [OLD_PLACE]: JSON.stringify({ [KEY]: '7001' }) })
    const right = names({ storage: old(), listed: [HOLD] })
    expect(await right.idOf(KEY)).toBe(HOLD.id)
    expect(right.asked).toEqual(['look up 7001'])

    const wrong = names({
      storage: old(),
      listed: [{ id: '7001', name: 'something/else/Yes' }],
      found: { 'fed decision': [TWIN] },
    })
    expect(await wrong.idOf(KEY)).toBe(TWIN.id)
  })

  it.each(['no json', '[]', 'null', '{"A":1,"B":{"id":"","name":"x"}}'])(
    'does no harm when it is broken: %s',
    async (text) => {
      const { keyOf, idOf } = names({ storage: memory({ [PLACE]: text }) })
      keyOf(HOLD)
      expect(await idOf(KEY)).toBe(HOLD.id)
    },
  )

  it('is no reason to stop when there is no room for it', async () => {
    const { keyOf, idOf } = names({
      storage: {
        getItem: () => null,
        setItem: () => {
          throw new Error('full')
        },
      },
    })
    keyOf(HOLD)
    expect(await idOf(KEY)).toBe(HOLD.id)
  })
})
