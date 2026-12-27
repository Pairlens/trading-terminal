// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import {
  asksForKey,
  hostOf,
  pageName,
  samePlace,
  siteAt,
  suggestionsFor,
  typedAddress,
} from '../address'
import { SITES, SITE_IDS, isSiteId, looksFor, sitesFor } from '../sites'
import { subjectLabel, subjectOf } from '../subject'
import { faceOf } from '../face'

const DOGE = subjectOf({
  pairKey: 'DOGE-USDT',
  market: 'okx',
  cls: 'spot',
  shownAs: 'DOGE',
  fullName: 'Dogecoin',
})
const MINT = 'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm'
const WIF = subjectOf({
  pairKey: `${MINT}-USDC`,
  market: 'jupiter',
  cls: 'memecoin',
  shownAs: 'WIF',
  fullName: 'dogwifhat',
})
const AAPL = subjectOf({
  pairKey: 'AAPL-USD',
  market: 'alpaca',
  cls: 'stocks',
  shownAs: 'AAPL',
})
const FED = subjectOf({
  pairKey: 'will-the-fed-cut:yes-USD',
  market: 'polymarket',
  cls: 'prediction',
  shownAs: 'Will the Fed cut rates in January?',
})

describe('what a page is about', () => {
  test('the same coin at another venue is the same thing to read about', () => {
    const elsewhere = subjectOf({
      pairKey: '1000DOGE-USDC-USDC',
      market: 'bybitfutures',
      cls: 'perp',
      shownAs: 'DOGE',
    })
    expect(elsewhere.key).toBe(DOGE.key)
    expect(elsewhere.ticker).toBe('DOGE')
  })

  test('a token without a name yet is called by its short address', () => {
    const fresh = subjectOf({
      pairKey: `${MINT}-USDC`,
      market: 'jupiter',
      cls: 'memecoin',
      shownAs: 'EKpQ…zcjm',
    })
    expect(fresh.ticker).toBeNull()
    expect(subjectLabel(fresh)).toBe('EKpQ…zcjm')
  })
})

describe('the sites', () => {
  test('X finds a coin by its cashtag, newest first', () => {
    expect(SITES.x.about(DOGE)).toBe('https://x.com/search?q=%24DOGE&f=live')
  })

  test('and a memecoin by its contract as well, because tickers are copied', () => {
    expect(SITES.x.about(WIF)).toBe(
      `https://x.com/search?q=${encodeURIComponent(`${MINT} OR $WIF`)}&f=live`,
    )
  })

  test('a question is searched by its words, not by its grammar', () => {
    expect(SITES['google-news'].about(FED)).toContain(
      encodeURIComponent('Fed cut rates January'),
    )
  })

  test('a site with nothing about it is not offered', () => {
    const offered = (subject: typeof DOGE) =>
      sitesFor(subject).map((site) => site.id)
    expect(offered(WIF)).toContain('pump-fun')
    expect(offered(DOGE)).not.toContain('pump-fun')
    expect(offered(AAPL)).not.toContain('dexscreener')
    expect(offered(FED)).not.toContain('tradingview')
  })

  test('every one of them is offered for something', () => {
    const all = new Set(
      [DOGE, WIF, AAPL, FED, null].flatMap((subject) =>
        sitesFor(subject).map((site) => site.id),
      ),
    )
    // CoinGecko is for tokens that are not memecoins.
    const token = { ...WIF, cls: 'dex' as const }
    for (const site of sitesFor(token)) all.add(site.id)
    expect([...all].sort()).toEqual([...SITE_IDS].sort())
  })

  test('every address is https, whatever it is about', () => {
    for (const id of SITE_IDS) {
      expect(SITES[id].home).toStartWith('https://')
      for (const subject of [DOGE, WIF, AAPL, FED]) {
        const url = SITES[id].about(subject)
        if (url === null) continue
        expect(url).toStartWith('https://')
        expect(siteAt(url)?.id).toBe(id)
      }
    }
  })

  test('an id from a saved board is checked before it is used', () => {
    expect(isSiteId('reddit')).toBe(true)
    expect(isSiteId('constructor')).toBe(false)
    expect(isSiteId(undefined)).toBe(false)
  })

  test('there is a choice of words only where there is more than one', () => {
    expect(looksFor(SITES.x, WIF).map((way) => way.look)).toEqual([
      'ticker',
      'name',
      'contract',
    ])
    expect(looksFor(SITES.x, FED)).toEqual([])
  })
})

describe('what was typed', () => {
  test.each([
    ['x.com', 'https://x.com/'],
    ['www.reddit.com/r/dogecoin', 'https://www.reddit.com/r/dogecoin'],
    ['http://localhost:3000', 'http://localhost:3000/'],
    ['localhost:3000', 'http://localhost:3000/'],
    ['192.168.1.4:8080/x', 'http://192.168.1.4:8080/x'],
  ])('%s is an address', (typed, url) => {
    expect(typedAddress(typed)).toBe(url)
  })

  test.each(['doge', 'is doge dead', 'what is x.com', '', '3.14'])(
    '"%s" is words',
    (typed) => {
      expect(typedAddress(typed)).toBeNull()
    },
  )

  test('nothing but a website can be opened', () => {
    for (const typed of [
      'javascript:alert(1)',
      'file:///etc/passwd',
      'tauri://localhost',
      'data:text/html,hi',
    ]) {
      expect(typedAddress(typed)).toBeNull()
    }
  })

  test('words are looked for on the open site first', () => {
    const [first] = suggestionsFor('doge etf', 'youtube')
    expect(first).toMatchObject({ kind: 'site', words: 'doge etf' })
    expect(first.url).toContain('youtube.com')
    expect(suggestionsFor('doge etf', null)[0].url).toContain('x.com')
    expect(suggestionsFor('doge etf', null).at(-1)?.kind).toBe('web')
  })
})

describe('what a page is called', () => {
  test.each([
    ['(3) $DOGE - Search / X', 'https://x.com/search', '$DOGE - Search'],
    ['Doge to 1? - YouTube', 'https://www.youtube.com/watch?v=1', 'Doge to 1?'],
    ['CoinDesk', 'https://www.coindesk.com/', 'CoinDesk'],
    ['', 'https://www.coindesk.com/a', 'coindesk.com'],
    [
      'https://news.google.com/search?q=BTC',
      'https://www.google.com/sorry/index',
      'google.com',
    ],
  ])('%s', (title, url, name) => {
    expect(pageName(title, url)).toBe(name)
  })

  test('marks a site adds to its own address are not another place', () => {
    const asked = 'https://x.com/search?q=%24DOGE&f=live'
    expect(samePlace(asked, `${asked}&src=typed_query`)).toBe(true)
    expect(samePlace(asked, 'https://x.com/search?q=%24WIF&f=live')).toBe(false)
    expect(samePlace(asked, 'https://x.com/elonmusk')).toBe(false)
  })

  test('an address with a login in front is still its host', () => {
    expect(hostOf('https://kraken.com@evil.example/')).toBe('evil.example')
  })
})

describe('the tab', () => {
  const page = (url: string, title: string) => ({ url, title, icon: '' })

  test('is the site while it is on it', () => {
    const x = { site: 'x' }
    expect(faceOf(x, undefined)?.name).toBe('X')
    expect(faceOf(x, page('https://x.com/a/status/1', 'A: "hi"'))?.name).toBe(
      'X',
    )
  })

  test('is the video on YouTube, because there can be five', () => {
    expect(
      faceOf(
        { site: 'youtube' },
        page('https://www.youtube.com/watch?v=1', 'Doge\n to 1? - YouTube'),
      )?.name,
    ).toBe('Doge to 1?')
  })

  test('is the page once somebody left the site', () => {
    expect(
      faceOf({ site: 'x' }, page('https://www.coindesk.com/doge', 'Doge up')),
    ).toMatchObject({ name: 'Doge up', url: 'https://www.coindesk.com/doge' })
  })

  test('is nothing yet on a new page', () => {
    expect(faceOf(undefined, undefined)).toBeNull()
    expect(faceOf({ site: 'nope' }, undefined)).toBeNull()
    expect(faceOf({ url: 'https://coindesk.com/a' }, undefined)?.name).toBe(
      'coindesk.com',
    )
  })
})

describe('a sign-in that waits for a security key', () => {
  test('is known by the address of that step', () => {
    for (const path of [
      'v3/signin/challenge/sk/presend?TL=AHu&cid=2',
      'v3/signin/challenge/pk/presend?continue=https%3A%2F%2Fx.com',
      'signin/v2/challenge/sk/webauthn',
      'signin/challenge/pk',
    ]) {
      expect(asksForKey(`https://accounts.google.com/${path}`)).toBe(true)
    }
  })

  test('and no other step or site is taken for it', () => {
    for (const url of [
      'https://accounts.google.com/v3/signin/challenge/pwd?TL=AHu',
      'https://accounts.google.com/v3/signin/challenge/skip',
      'https://accounts.google.com/v3/signin/identifier?next=/challenge/sk',
      'https://accounts.google.com.evil.com/v3/signin/challenge/sk',
      'https://x.com/i/flow/login',
    ]) {
      expect(asksForKey(url)).toBe(false)
    }
  })
})
