// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What happens to a page while the terminal around it moves: another tab,
 * another board, a menu over it, a panel that is closed and put back.
 *
 * The desktop app is played by a list of what it was asked. The clock and the
 * frames are turned by hand, so nothing here waits for anything.
 */
import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import {
  CLOSED_KEEPS_MS,
  MOST_AWAKE,
  SLEEPS_AFTER_MS,
  WebPages,
  useWebPages,
} from '../pages'
import type { PageNews, Place, WebBridge } from '../bridge'

const X = 'https://x.com/search?q=%24DOGE'
const VIDEO = 'https://www.youtube.com/watch?v=1'

type Timer = { at: number; run: () => void }

let now = 0
let timers = new Map<number, Timer>()
let frames: Array<() => void> = []
let nextId = 1
/** What lies on top of the board, as far as a point on the screen can tell. */
let cover: object | null = null
let asked: Array<string> = []
let tell: (news: PageNews) => void = () => {}
let read: (id: string) => object | null = () => null
let refuses: ReadonlySet<string> = new Set()
let pages: WebPages

const real = {
  setTimeout: globalThis.setTimeout,
  clearTimeout: globalThis.clearTimeout,
  requestAnimationFrame: globalThis.requestAnimationFrame,
  document: globalThis.document,
  window: globalThis.window,
}

/** Let every promise that can go on do so. */
async function settle() {
  for (let i = 0; i < 40; i++) await Promise.resolve()
}

async function wait(ms: number) {
  const until = now + ms
  for (;;) {
    await settle()
    const due = [...timers].filter(([, timer]) => timer.at <= until)
    if (due.length === 0) break
    due.sort((a, b) => a[1].at - b[1].at)
    const [id, timer] = due[0]
    timers.delete(id)
    now = Math.max(now, timer.at)
    timer.run()
  }
  now = until
}

/** Frames until the board has come to rest. */
async function draw() {
  pages.wake()
  for (let i = 0; i < 40; i++) {
    await settle()
    const due = frames
    frames = []
    for (const frame of due) frame()
    now += 16
  }
  await settle()
}

const pageOf = (url: string, video?: { playing: boolean }) => ({
  back: false,
  forward: false,
  page: JSON.stringify({
    href: url,
    title: 'A page',
    video: video ? { ...video, muted: false, width: 16, height: 9 } : null,
  }),
})

function bridge(): WebBridge {
  const say =
    (what: string) =>
    async (...rest: Array<unknown>) => {
      asked.push([what, ...rest].map(String).join(' '))
    }
  return {
    abilities: async () => ({ ownStore: true, dark: true }),
    listen: async (listener: (news: PageNews) => void) => {
      tell = listener
      return () => {}
    },
    open: async ({ id, url }: { id: string; url: string }) => {
      asked.push(`open ${id} ${url}`)
      if (refuses.has(url)) throw new Error('refused')
    },
    go: say('go'),
    place: async (id: string, place: Place | null, visible?: boolean) => {
      if (place && place.x + place.width < 0) asked.push(`aside ${id}`)
      if (visible !== undefined)
        asked.push(`${visible ? 'show' : 'hide'} ${id}`)
    },
    fake: async () => ({ brand: 'Kraken', real: 'kraken.com' }),
    trust: say('trust'),
    step: say('step'),
    zoom: say('zoom'),
    dark: say('dark'),
    read: async (id: string) => read(id),
    text: async (id: string) => {
      const said = read(id)
      return said ? JSON.stringify(said) : null
    },
    picture: async () => new ArrayBuffer(0),
    corner: async (id: string, on: boolean) => {
      asked.push(`corner ${id} ${on}`)
      return true
    },
    window: async (id: string, url: string) => {
      asked.push(`window ${id} ${url}`)
    },
    windowTitle: say('title'),
    windowTop: say('top'),
    windowClose: async (id: string) => {
      asked.push(`window-close ${id}`)
      return 'https://x.com/elsewhere'
    },
    close: say('close'),
    closeAll: async () => {},
    forget: say('forget'),
  } as unknown as WebBridge
}

/** A panel on the board, as big as it is told to be. */
function panel(width = 500): HTMLElement {
  const element = {
    isConnected: true,
    parentElement: null,
    getBoundingClientRect: () => ({
      left: 100,
      top: 100,
      right: 100 + width,
      bottom: 700,
      width,
      height: 600,
    }),
    closest: () => null,
    contains: () => false,
  }
  return element as unknown as HTMLElement
}

const page = (id: string) => useWebPages.getState().pages[id]
const heard = (what: string) => asked.filter((entry) => entry.startsWith(what))

beforeEach(() => {
  now = 1_000_000
  timers = new Map()
  frames = []
  cover = null
  asked = []
  read = () => null
  refuses = new Set()
  Object.assign(globalThis, {
    setTimeout: (run: () => void, ms = 0) => {
      timers.set(nextId, { at: now + ms, run })
      return nextId++
    },
    clearTimeout: (id: number) => timers.delete(id),
    requestAnimationFrame: (run: () => void) => frames.push(run),
    document: {
      hidden: false,
      querySelector: () => null,
      elementFromPoint: () => cover,
    },
    // Another file may have left one behind.
    window: undefined,
  })
  useWebPages.setState({
    pages: {},
    corner: null,
    tabs: [],
    files: [],
    wanted: null,
  })
  pages = new WebPages({
    bridge: bridge(),
    now: () => now,
    dark: () => true,
    ground: () => [0, 0, 0],
    zoomOf: () => 1,
  })
})

afterEach(() => {
  Object.assign(globalThis, real)
})

describe('a page in its panel', () => {
  test('is shown once its panel stands still with nothing over it', async () => {
    void pages.open('a', X, 'x||DOGE')
    await draw()
    expect(heard('open')).toEqual([`open a ${X}`])
    expect(heard('show')).toEqual([])
    pages.attach('a', panel())
    await draw()
    expect(heard('show')).toEqual(['show a'])
  })

  test('goes to the next address itself, so "back" leads back', async () => {
    pages.attach('a', panel())
    void pages.open('a', X)
    await draw()
    void pages.open('a', VIDEO)
    await draw()
    expect(heard('open')).toHaveLength(1)
    expect(heard('go')).toEqual([`go a ${VIDEO}`])
  })

  test('is not mixed up with the page it was sent away from', async () => {
    const DOGE = 'https://stocktwits.com/symbol/DOGE.X'
    const BTC = 'https://stocktwits.com/symbol/BTC.X'
    pages.attach('a', panel())
    void pages.open('a', DOGE)
    await draw()
    read = () => pageOf(DOGE)
    tell({ id: 'a', kind: 'finished', url: DOGE })
    await draw()
    expect(page('a').reading?.url).toBe(DOGE)

    // Another pair on the chart. What the old page still says no longer counts.
    void pages.open('a', BTC)
    await draw()
    tell({ id: 'a', kind: 'finished', url: DOGE })
    await draw()
    expect(page('a')).toMatchObject({ url: BTC, loading: true, reading: null })

    tell({ id: 'a', kind: 'started', url: BTC })
    read = () => pageOf(BTC)
    tell({ id: 'a', kind: 'finished', url: BTC })
    await draw()
    expect(page('a').loading).toBe(false)
    expect(page('a').reading?.url).toBe(BTC)
    // A link in the page: the same, from the moment it is on its way.
    tell({ id: 'a', kind: 'started', url: X })
    expect(page('a')).toMatchObject({ loading: true, reading: null })
  })

  test('steps aside for a menu and comes back after it', async () => {
    pages.attach('a', panel())
    void pages.open('a', X)
    await draw()
    cover = { menu: true }
    await draw()
    await wait(500)
    await draw()
    expect(heard('hide')).toEqual(['hide a'])
    cover = null
    await draw()
    expect(heard('show')).toHaveLength(2)
  })

  test('is made smaller where a site would not fit', async () => {
    pages.attach('a', panel(300))
    void pages.open('a', X)
    await draw()
    const { zoom } = pages['bodies'].get('a')!
    expect(zoom).toBeLessThan(0.75)
    expect(zoom).toBeGreaterThanOrEqual(0.6)
  })

  test('hears of its size one call at a time, and the newest last', async () => {
    let answer = () => {}
    const slow = bridge()
    slow.zoom = (id, zoom) => {
      asked.push(`zoom ${id} ${zoom}`)
      return new Promise<void>((done) => (answer = done))
    }
    pages = new WebPages({
      bridge: slow,
      now: () => now,
      dark: () => true,
      ground: () => [0, 0, 0],
      zoomOf: () => 1,
    })
    const leave = pages.attach('a', panel())
    void pages.open('a', X)
    await draw()
    for (const width of [387, 344, 301]) {
      leave()
      pages.attach('a', panel(width))
      await draw()
    }
    // The first one has not come back yet, so nothing may overtake it.
    expect(heard('zoom')).toEqual(['zoom a 0.9'])
    answer()
    await draw()
    expect(heard('zoom')).toEqual(['zoom a 0.9', 'zoom a 0.7'])
  })
})

describe('a page whose panel is not on screen', () => {
  test('stays open behind another tab', async () => {
    const leave = pages.attach('a', panel())
    void pages.open('a', X)
    await draw()
    leave()
    await wait(60_000)
    expect(heard('hide')).toEqual(['hide a'])
    expect(heard('close')).toEqual([])
    pages.attach('a', panel())
    await draw()
    expect(heard('open')).toHaveLength(1)
    expect(heard('show')).toHaveLength(2)
  })

  test('goes to sleep when nobody comes back to it', async () => {
    const leave = pages.attach('a', panel())
    void pages.open('a', X)
    await draw()
    leave()
    now += SLEEPS_AFTER_MS - 1000
    pages['tick']()
    expect(heard('close')).toEqual([])
    now += 2000
    pages['tick']()
    expect(heard('close')).toEqual(['close a'])
    // Gone, so its panel opens it again from what it remembers.
    expect(page('a')).toBeUndefined()
  })

  test('the oldest ones make room, never the one on screen', async () => {
    pages.attach('on-screen', panel())
    void pages.open('on-screen', X)
    await draw()
    for (let i = 0; i < MOST_AWAKE; i++) {
      now += 1000
      void pages.open(`away-${i}`, X)
      await draw()
    }
    expect(heard('close')).toEqual(['close away-0'])
  })
})

describe('closing a panel', () => {
  test('ends its page a little later, silent from the start', async () => {
    const leave = pages.attach('a', panel())
    void pages.open('a', VIDEO)
    await draw()
    leave()
    pages.closed('a')
    expect(heard('step')).toEqual(['step a pause'])
    await wait(CLOSED_KEEPS_MS - 100)
    expect(heard('close')).toEqual([])
    await wait(200)
    expect(heard('close')).toEqual(['close a'])
    expect(page('a')).toBeUndefined()
  })

  test('and "Undo" finds it as it was', async () => {
    const leave = pages.attach('a', panel())
    void pages.open('a', X)
    await draw()
    leave()
    pages.closed('a')
    await wait(3000)
    pages.reopened('a')
    pages.attach('a', panel())
    await wait(CLOSED_KEEPS_MS * 2)
    await draw()
    expect(heard('close')).toEqual([])
    expect(heard('open')).toHaveLength(1)
  })
})

describe('an address that pretends to be an exchange', () => {
  const FAKE = 'https://kraken-login.example/'

  test('is not opened, and says who it pretends to be', async () => {
    refuses = new Set([FAKE])
    pages.attach('a', panel())
    void pages.open('a', FAKE)
    await draw()
    expect(page('a').fake).toEqual({
      url: FAKE,
      brand: 'Kraken',
      real: 'kraken.com',
    })
    expect(heard('show')).toEqual([])
  })

  test('can be opened all the same, by asking for it', async () => {
    refuses = new Set([FAKE])
    pages.attach('a', panel())
    void pages.open('a', FAKE)
    await draw()
    refuses = new Set()
    void pages.openAnyway('a')
    await draw()
    expect(heard('trust')).toEqual([`trust ${FAKE}`])
    expect(page('a').fake).toBeNull()
    expect(heard('show')).toEqual(['show a'])
  })

  test('stopped halfway leaves the page before it in place', async () => {
    pages.attach('a', panel())
    void pages.open('a', X)
    await draw()
    tell({
      id: 'a',
      kind: 'fake',
      url: FAKE,
      brand: 'Kraken',
      real: 'kraken.com',
    })
    await draw()
    await wait(500)
    expect(heard('hide')).toEqual(['hide a'])
    pages.leaveFake('a')
    await draw()
    expect(heard('go')).toEqual([])
    expect(heard('show')).toHaveLength(2)
  })
})

describe('a video', () => {
  const playing = async (id: string) => {
    const leave = pages.attach(id, panel())
    void pages.open(id, VIDEO)
    await draw()
    read = () => pageOf(VIDEO, { playing: true })
    tell({ id, kind: 'finished', url: VIDEO })
    await draw()
    return leave
  }

  test('goes on in the corner when its tab is left', async () => {
    const leave = await playing('a')
    pages.setCornerStage(panel(372))
    leave()
    await wait(100)
    expect(useWebPages.getState().corner).toEqual({ id: 'a', byItself: true })
    // And back into its panel as soon as that is there again.
    pages.attach('a', panel())
    await draw()
    expect(useWebPages.getState().corner).toBeNull()
    expect(heard('corner')).toEqual(['corner a true', 'corner a false'])
  })

  test('goes on under a menu, out of sight and never hidden', async () => {
    await playing('a')
    cover = { menu: true }
    await draw()
    await wait(500)
    await draw()
    expect(heard('aside')).toEqual(['aside a'])
    expect(heard('hide')).toEqual([])
    cover = null
    await draw()
    expect(heard('show')).toHaveLength(2)
  })

  test('that is paused stays where it is', async () => {
    const leave = await playing('a')
    read = () => pageOf(VIDEO, { playing: false })
    pages['tick']()
    await settle()
    leave()
    await wait(100)
    expect(useWebPages.getState().corner).toBeNull()
  })

  test('in a panel that was closed does not go to the corner', async () => {
    const leave = await playing('a')
    leave()
    pages.closed('a')
    await wait(100)
    expect(useWebPages.getState().corner).toBeNull()
  })

  test('put there by hand is not pushed out by another', async () => {
    await playing('a')
    void pages.toCorner('a')
    await settle()
    const leave = await playing('b')
    leave()
    await wait(100)
    expect(useWebPages.getState().corner).toEqual({ id: 'a', byItself: false })
  })
})

describe('a page in a window of its own', () => {
  const windowed = async () => {
    const leave = pages.attach('a', panel())
    void pages.open('a', X, 'x||DOGE')
    await draw()
    void pages.toWindow('a', 'DOGE')
    await settle()
    return leave
  }

  test('is one page, not two', async () => {
    await windowed()
    expect(heard('window ')).toEqual([`window a ${X}`])
    expect(heard('close')).toEqual(['close a'])
    expect(page('a').windowed).toEqual({ onTop: true })
  })

  test('still follows the chart', async () => {
    await windowed()
    void pages.open('a', 'https://x.com/search?q=%24WIF', 'x||WIF')
    await settle()
    expect(heard('window ')).toHaveLength(2)
    expect(heard('open')).toHaveLength(1)
    expect(page('a').windowed).not.toBeNull()
  })

  test('comes back on the page it was on', async () => {
    await windowed()
    void pages.fromWindow('a')
    await draw()
    expect(page('a')).toMatchObject({
      url: 'https://x.com/elsewhere',
      windowed: null,
    })
    expect(heard('open').at(-1)).toBe('open a https://x.com/elsewhere')
  })

  test('comes back too when its window is closed', async () => {
    await windowed()
    tell({ id: 'a', kind: 'windowClosed', url: VIDEO })
    await draw()
    expect(heard('open').at(-1)).toBe(`open a ${VIDEO}`)
  })

  test('outlives its panel, and then ends with its window', async () => {
    const leave = await windowed()
    leave()
    pages.closed('a')
    await wait(CLOSED_KEEPS_MS * 2)
    expect(page('a').windowed).not.toBeNull()
    tell({ id: 'a', kind: 'windowClosed', url: X })
    await draw()
    expect(page('a')).toBeUndefined()
    expect(heard('open')).toHaveLength(1)
  })
})

describe('forgetting what sites saved', () => {
  test('is not done before the app says so', async () => {
    pages.attach('a', panel())
    void pages.open('a', X)
    await draw()
    const { done, forget } = later()
    let forgotten = false
    void pages.forget().then(() => (forgotten = true))
    await settle()
    expect(heard('close')).toEqual(['close a'])
    expect(forgotten).toBe(false)

    // Asked again meanwhile, and a site opened too early: both wait for it.
    void pages.forget()
    void pages.open('a', VIDEO)
    await draw()
    expect(forget).toHaveLength(1)
    expect(heard('open')).toEqual([`open a ${X}`])

    done()
    await draw()
    expect(forgotten).toBe(true)
    expect(heard('open').at(-1)).toBe(`open a ${VIDEO}`)
  })

  test('says so when it did not work, and sites open again', async () => {
    const { fail } = later()
    const told = pages.forget().catch(String)
    fail('still there')
    expect(await told).toBe('still there')
    void pages.open('a', X)
    await draw()
    expect(heard('open')).toEqual([`open a ${X}`])
  })

  test('takes a page along that was just opening', async () => {
    const opening = Promise.withResolvers<void>()
    pages['env'].bridge.open = () => opening.promise
    void pages.open('a', X)
    await settle()
    void pages.forget()
    opening.resolve()
    await settle()
    expect(heard('close')).toEqual(['close a'])
  })

  /** The desktop app takes as long as the test wants. */
  function later() {
    const answer = Promise.withResolvers<void>()
    const forget: Array<string> = []
    pages['env'].bridge.forget = () => {
      forget.push('asked')
      return answer.promise
    }
    return { forget, done: () => answer.resolve(), fail: answer.reject }
  }
})

test('a link that wants a tab is handed to the board', async () => {
  void pages.open('a', X)
  await draw()
  tell({ id: 'a', kind: 'tab', url: VIDEO })
  expect(useWebPages.getState().tabs).toEqual([{ from: 'a', url: VIDEO }])
})
