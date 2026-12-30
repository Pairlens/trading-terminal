// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/** What only the exchange knows about an account: its kind, or its number. */
import { afterEach, describe, expect, it } from 'bun:test'
import { createExchange } from '../core/exchange'
import {
  FakeNet,
  market,
  plainSocket,
  pretend,
  pretendAccount,
  until,
  wait,
} from './pretend'
import type { Exchange } from '../core/exchange'
import type { StreamState } from '../core/watch'
import type { AccountFile } from '../format'
import type { Key, Order } from '../types'

let open: Exchange | null = null
afterEach(() => open?.close())

const A = market('A')
const order = (mode: Order['mode'] = 'live'): Order => ({
  id: '1',
  mode,
  market: A,
  side: 'buy',
  type: 'limit',
  size: { coins: '1' },
  price: '10',
})

const money = (to: string) => () => ({
  asks: [{ to, read: (all: any) => all }],
  read: ([all]: Array<any>) => all,
})

function start(
  more: Partial<AccountFile> = {},
  { paper = false, other = {} } = {},
) {
  const net = new FakeNet().answer('/markets', [A])
  const exchange = createExchange(
    pretend({
      ...(paper ? { rest: () => 'https://pretend.test' } : {}),
      sockets: { public: plainSocket },
      account: pretendAccount({
        balances: money('/first'),
        otherKind: {
          is: ({ region }) =>
            region === 'ES'
              ? false
              : { to: '/kind', signed: true, read: ({ is }: any) => is },
          file: pretendAccount({
            balances: money('/second'),
            place: () => ({
              to: '/other-place',
              method: 'POST',
              signed: true,
              read: ({ id }: any) => ({ id }),
            }),
            ...other,
          }),
        },
        ...more,
      }),
    }),
    { network: net.network, paper },
  )
  open = exchange
  net
    .answer('/first', [{ currency: 'USD', total: '1', available: '1' }])
    .answer('/second', [{ currency: 'USD', total: '2', available: '2' }])
  const connect = (region?: string) =>
    exchange.connect({ key: { word: 'secret' }, region })
  const asked = (part: string) =>
    net.asked.filter((url) => url.endsWith(part)).length
  return { net, connect, asked }
}

describe('an account of one of two kinds', () => {
  it('asks once which one it is, signed, and then goes by that', async () => {
    const { net, connect, asked } = start()
    net.answer('/kind', { is: true }).answer('/other-place', { id: '5' })
    const account = connect()
    const [held, placed] = await Promise.all([
      account.balances(),
      account.placeOrder(order()),
    ])
    expect(held[0].total).toBe('2')
    expect(placed).toMatchObject({ state: 'accepted', id: '5' })
    expect(asked('/kind')).toBe(1)
    const kind = net.sent.find(({ url }) => url.endsWith('/kind'))
    expect(kind?.headers.Signed).toStartWith('secret')
  })

  it('is the first one when the exchange says so', async () => {
    const { net, connect } = start()
    net.answer('/kind', { is: false })
    expect((await connect().balances())[0].total).toBe('1')
  })

  it('is not asked where there is only one kind', async () => {
    const { connect, asked } = start()
    expect((await connect('ES').balances())[0].total).toBe('1')
    expect(asked('/kind')).toBe(0)
  })

  it('sends no order while nobody can say, and asks again for the next', async () => {
    const { net, connect, asked } = start()
    net.answer('/other-place', { id: '5' })
    const account = connect()
    expect(await account.placeOrder(order())).toMatchObject({
      state: 'refused',
    })
    expect(net.asked.some((url) => url.includes('place'))).toBe(false)
    net.answer('/kind', { is: true })
    expect(await account.placeOrder(order())).toMatchObject({
      state: 'accepted',
    })
    expect(asked('/other-place')).toBe(1)
  })

  it('listens on the one it turned out to be', async () => {
    const { net, connect } = start()
    net.answer('/kind', { is: true })
    const states: Array<StreamState['is']> = []
    const heard: Array<string> = []
    const stop = connect().watchBalances(
      ([{ total }]) => heard.push(total),
      ({ is }) => states.push(is),
    )
    await until(() => heard.length > 0)
    expect(heard[0]).toBe('2')
    expect(states[0]).toBe('starting')
    stop()
  })

  it('answers nothing after it was closed', async () => {
    const { net, connect } = start()
    net.answer('/kind', { is: true })
    const account = connect()
    account.close()
    await expect(account.balances()).rejects.toThrow('closed')
    expect(await account.placeOrder(order())).toMatchObject({
      state: 'refused',
    })
  })
})

describe('an account whose requests repeat what only the exchange knows', () => {
  const about: AccountFile['about'] = [
    () => ({
      to: '/number',
      signed: true,
      read: ({ id }: any) => ({ number: String(id) }),
    }),
  ]
  const place: AccountFile['place'] = (_, { word, number }) => ({
    to: `/other-place?${number}`,
    method: 'POST',
    signed: true,
    read: ({ id }: any) => ({ id: `${word} ${id}` }),
  })

  it('asks for it once, and has it next to the key from then on', async () => {
    const { net, connect, asked } = start({
      about,
      place,
      otherKind: undefined,
    })
    net.answer('/number', { id: 7 }).answer('/other-place', { id: 5 })
    const account = connect()
    const [first, second] = await Promise.all([
      account.placeOrder(order()),
      account.placeOrder({ ...order(), id: '2' }),
    ])
    expect([first, second]).toMatchObject([
      { state: 'accepted', id: 'secret 5' },
      { state: 'accepted', id: 'secret 5' },
    ])
    expect(asked('/number')).toBe(1)
    expect(asked('/other-place?7')).toBe(2)
  })

  it('sends no order while nobody says it', async () => {
    const { net, connect } = start({ about, place, otherKind: undefined })
    expect(await connect().placeOrder(order())).toMatchObject({
      state: 'refused',
    })
    expect(net.asked.some((url) => url.includes('place'))).toBe(false)
  })

  it('asks for that of the kind it is', async () => {
    const { net, connect, asked } = start(
      { about, place },
      {
        other: { about, place },
      },
    )
    net
      .answer('/kind', { is: true })
      .answer('/number', { id: 8 })
      .answer('/other-place', { id: 5 })
    await connect().placeOrder(order())
    expect(asked('/number')).toBe(1)
    expect(asked('/other-place?8')).toBe(1)
  })

  it('needs no question where the place says which kind it is', async () => {
    const { connect, asked } = start({
      otherKind: {
        is: ({ paper }) => !paper,
        file: pretendAccount({ balances: money('/second') }),
      },
    })
    expect((await connect().balances())[0].total).toBe('2')
    expect(asked('/kind')).toBe(0)
  })
})

describe('an account that takes several questions', () => {
  const place: AccountFile['place'] = (_, { word, number, home }) => ({
    to: `/other-place?${word}&${number}&${home}`,
    method: 'POST',
    signed: true,
    read: ({ id }: any) => ({ id }),
  })
  const sign: AccountFile['sign'] = ({ to }, { word, number }) => ({
    to,
    headers: { Signed: `${word} ${number}` },
  })
  const about: AccountFile['about'] = [
    () => ({
      to: '/number',
      signed: true,
      read: ({ id }: any) => ({ number: String(id) }),
    }),
    ({ number }) => ({
      asks: [{ to: `/home?${number}`, read: (all: any) => all }],
      read: ([{ home }]: [{ home?: string }]) =>
        home ? { home } : 'Nobody lives here',
    }),
    ({ home }) =>
      home === 'known'
        ? null
        : { to: '/rest', read: () => ({ home: `${home}!` }) },
  ]
  const only = { about, place, sign, otherKind: undefined }

  it('asks one after the other, and each knows what was said before', async () => {
    const { net, connect, asked } = start(only)
    net
      .answer('/number', { id: 7 })
      .answer('/home?7', { home: 'here' })
      .answer('/rest', {})
      .answer('/other-place', { id: '5' })
    await connect().placeOrder(order())
    expect(asked('/other-place?secret&7&here!')).toBe(1)
    const signed = net.sent
      .filter(({ headers }) => headers.Signed)
      .map(({ url, headers }) => [url.split('/').at(-1), headers.Signed])
    // What needs no signature gets none, and what it was told goes in it.
    expect(signed).toEqual([
      ['number', 'secret undefined'],
      ['other-place?secret&7&here!', 'secret 7'],
    ])
  })

  it('may have nothing left to ask', async () => {
    const { net, connect, asked } = start(only)
    net
      .answer('/number', { id: 7 })
      .answer('/home', { home: 'known' })
      .answer('/other-place', { id: '5' })
    await connect().placeOrder(order())
    expect(asked('/rest')).toBe(0)
    expect(asked('/other-place?secret&7&known')).toBe(1)
  })

  it('says why it cannot be used, and sends nothing', async () => {
    const { net, connect } = start(only)
    net.answer('/number', { id: 7 }).answer('/home', {})
    expect(await connect().placeOrder(order())).toMatchObject({
      state: 'refused',
      error: { kind: 'no-account', message: 'Nobody lives here' },
    })
    expect(net.asked.some((url) => url.includes('place'))).toBe(false)
  })
})

describe('a key that somebody has to be asked for', () => {
  const later = (key: () => Promise<Key>) => {
    const { net } = start({ otherKind: undefined })
    net.answer('/place', { id: '5' })
    return { net, account: open!.connect({ key }) }
  }

  it('is asked for once, before the first thing somebody wants', async () => {
    let times = 0
    const { net, account } = later(async () => {
      times++
      return { word: 'late' }
    })
    await wait(1)
    expect(times).toBe(0)
    await Promise.all([account.placeOrder(order()), account.balances()])
    await account.balances()
    expect(times).toBe(1)
    const placed = net.sent.find(({ url }) => url.endsWith('/place'))
    expect(placed?.headers.Signed).toStartWith('late')
  })

  it('says why there is none, and asks again the next time', async () => {
    const keys = [
      () => Promise.reject(new Error('This wallet is locked')),
      async () => ({}),
      async () => ({ word: 'late' }),
    ]
    const { account } = later(() => keys.shift()!())
    const answers = [
      await account.placeOrder(order()),
      await account.placeOrder(order()),
      await account.placeOrder(order()),
    ]
    expect(answers).toMatchObject([
      {
        state: 'refused',
        error: { kind: 'key', message: 'This wallet is locked' },
      },
      {
        state: 'refused',
        error: { kind: 'key', message: 'A key for Pretend needs its word' },
      },
      { state: 'accepted' },
    ])
    // Whoever has the keys knows its own error again.
    const [locked] = answers
    expect(locked.state === 'refused' && locked.error.cause).toMatchObject({
      message: 'This wallet is locked',
    })
  })
})

describe('an exchange that only looks orders over', () => {
  const tryOut: AccountFile['tryOut'] = () => ({
    to: '/try',
    method: 'POST',
    signed: true,
    read: () => {},
  })

  it('says why not where it does not do that for one of them', async () => {
    const { net, connect } = start(
      { tryOut },
      { paper: true, other: { tryOut: 'Not for this kind' } },
    )
    net.answer('/kind', { is: true }).answer('/try', {})
    const answer = await connect().placeOrder(order('paper'))
    expect(answer).toMatchObject({
      state: 'refused',
      error: { message: 'Not for this kind' },
    })
    expect(net.asked.some((url) => /place|try/.test(url))).toBe(false)
  })

  it('never places one for real because the other kind cannot be tried', async () => {
    const { net, connect } = start({ tryOut }, { paper: true })
    net.answer('/kind', { is: true }).answer('/other-place', { id: '5' })
    expect(await connect().placeOrder(order('paper'))).toMatchObject({
      state: 'refused',
    })
    expect(net.asked.some((url) => url.includes('place'))).toBe(false)
  })
})
