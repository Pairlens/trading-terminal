// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** An exchange that does not answer is not an account with nothing in it. */
import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  spyOn,
} from 'bun:test'

import { AccountKeyError } from '@pairlens/market-engine/errors'
import { loadBalances, tellAccountNews } from '../account-balances'
import { nextReadMs } from '@/hooks/use-futures-positions'
import { hush, toast, useMessagesStore } from '@/lib/messages'
import {
  clearBalances,
  getBalances,
  ownedBalances,
} from '@/stores/balances-store'

const usdt = { currency: 'USDT', available: '100', frozen: '0', total: '100' }
const load = (read: () => Promise<unknown>) =>
  loadBalances({ read, scope: 'cred', market: 'binance', venue: 'Binance' })
const down = async () => {
  throw new Error('timed out')
}
const held = () => getBalances().map((b) => [b.currency, b.total])

const notice = spyOn(toast, 'error')
const warn = spyOn(console, 'warn')

beforeEach(() => {
  clearBalances()
  notice.mockReset()
  warn.mockImplementation(() => {})
})
afterEach(clearBalances)
// Every file shares one process: the next one needs the real ones back.
afterAll(() => {
  notice.mockRestore()
  warn.mockRestore()
})

describe('loadBalances', () => {
  it('replaces what was there with what the exchange says', async () => {
    await load(async () => [usdt])
    await load(async () => [{ ...usdt, currency: 'BTC', total: '2' }])
    expect(held()).toEqual([['BTC', '2']])
    await load(async () => [])
    expect(held()).toEqual([])
  })

  it('keeps the last answer when the exchange does not give one', async () => {
    await load(async () => [usdt])
    await load(down)
    expect(held()).toEqual([['USDT', '100']])
    expect(notice).not.toHaveBeenCalled()
  })

  it('says so when there is no answer to keep', async () => {
    await load(down)
    expect(notice).toHaveBeenCalledTimes(1)
    expect(notice.mock.calls[0]?.[1]).toMatchObject({
      id: 'account-unread:binance',
    })
  })

  it('says what is wrong with the key when the connector knows', async () => {
    await load(async () => {
      throw new AccountKeyError('This key has run out. Make a new one')
    })
    expect(notice.mock.calls[0]?.[1]).toMatchObject({
      id: 'account-unread:binance',
      description: 'This key has run out. Make a new one',
    })
  })

  it('stays quiet where the user may never have opened an account', async () => {
    await loadBalances({ read: down, scope: 'cred', market: 'polymarket' })
    expect(notice).not.toHaveBeenCalled()
  })
})

describe('what someone owns', () => {
  const read = (market: string, scope: string, sameAsSpot?: boolean) =>
    loadBalances({ read: async () => [{ ...usdt, sameAsSpot }], scope, market })
  const owned = () =>
    ownedBalances(getBalances())
      .map((b) => b.credentialId)
      .sort()

  it('counts an account once that serves spot and futures', async () => {
    await read('okx', 'a')
    await read('okx-futures', 'a@okx-futures', true)
    await read('okx', 'b')
    await read('okx-futures', 'b@okx-futures', true)
    expect(owned()).toEqual(['a', 'b'])
  })

  it('keeps the futures side while the spot side is read again', async () => {
    await read('binance', 'a')
    await read('binance-futures', 'a@binance-futures')
    await read('binance', 'a')
    expect(owned()).toEqual(['a', 'a@binance-futures'])
  })

  it('counts the futures side when the spot side is switched off', async () => {
    await read('okx', 'a')
    await read('okx-futures', 'b@okx-futures', true)
    expect(owned()).toEqual(['a', 'b@okx-futures'])
  })

  it('counts a futures wallet of its own as more money', async () => {
    await read('binance', 'a')
    await read('binance-futures', 'a@binance-futures')
    expect(owned()).toEqual(['a', 'a@binance-futures'])
  })
})

describe('asking an account for its positions again', () => {
  it('tries soon a few times, then once a minute', () => {
    expect([0, 1, 2, 3, 4, 5, 500].map(nextReadMs)).toEqual([
      60_000, 5_000, 5_000, 5_000, 5_000, 60_000, 60_000,
    ])
  })
})

describe('how an account is doing', () => {
  const okx = (scope: string) => ({ market: 'okx', venue: 'OKX', scope })
  const notices = () =>
    useMessagesStore.getState().messages.filter((m) => !m.leaving)
  afterEach(() => hush())

  it('stays on screen while an exchange sends no updates, and says when it does again', () => {
    tellAccountNews('unheard', okx('one'))
    expect(notices()).toHaveLength(1)
    expect(notices()[0].stays).toBe(true)
    const words = notices()[0].title

    tellAccountNews('fine', okx('one'))
    expect(notices()).toHaveLength(1)
    expect(notices()[0].title).not.toBe(words)
    expect(notices()[0].stays).toBeFalsy()
  })

  it('waits for the second account at the same exchange', () => {
    tellAccountNews('unheard', okx('one'))
    tellAccountNews('unheard', okx('two'))
    const words = notices()[0].title
    tellAccountNews('fine', okx('one'))
    expect(notices().map((m) => m.title)).toEqual([words])
    tellAccountNews('gone', okx('two'))
    expect(notices()).toEqual([])
  })
})
