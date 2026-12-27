// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The half of the check that runs inside the terminal, put into its page by
 * `run.ts --prepare`. It uses the Web panel the way a person would, by its
 * buttons, and asks the websites themselves what they see.
 */
import { HOST } from './shared'
import type { Beat, Line, Visit } from './shared'

const STEP = 'web-panel-check'
const PAIR = '/spot/okx/DOGE-USDT'

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms))
const post = (path: string, body: unknown) =>
  fetch(HOST + path, { method: 'POST', body: JSON.stringify(body) })
const say = (check: string, ok: boolean, detail: unknown = '') =>
  post('/say', { check, ok, detail: String(detail) } satisfies Line)
const picture = (name: string) => post('/picture', { name })

async function until<T>(
  look: () => T | Promise<T>,
  what: string,
  ms = 20_000,
): Promise<NonNullable<T>> {
  const end = Date.now() + ms
  for (;;) {
    const seen = await look()
    if (seen) return seen
    if (Date.now() > end) throw new Error(`waited for ${what}`)
    await sleep(150)
  }
}

/** The latest word of one of the websites, if it said anything just now. */
async function beat(page: string): Promise<Beat | null> {
  const beats = (await (await fetch(`${HOST}/beats`)).json()) as {
    now: number
    pages: Record<string, Beat | undefined>
  }
  const last = beats.pages[page]
  return last && beats.now - last.at < 1500 ? last : null
}
async function beatWhere(
  page: string,
  fits: (beat: Beat) => boolean,
  what: string,
) {
  let last: Beat | null = null
  return until(async () => {
    last = await beat(page)
    return last && fits(last) ? last : null
  }, what).catch((error: Error) => {
    throw new Error(
      `${error.message}. It last said ${JSON.stringify(last)} in a panel of ${stageWidth()} px`,
    )
  })
}

const stageWidth = () =>
  Math.round(
    document.querySelector('[data-web-stage]')?.getBoundingClientRect().width ??
      0,
  )
/**
 * A narrow panel shows a page smaller, so the page thinks it is wider. The
 * same numbers as in lib/web-panel/pages.ts.
 */
const FITS_FROM = 430
const SMALLEST = 0.6
const fillsPanel = (now: Beat) => {
  const zoom = Math.min(1, Math.max(SMALLEST, stageWidth() / FITS_FROM))
  return Math.abs(now.width - stageWidth() / zoom) <= 5
}

function named(text: string): HTMLElement | null {
  const all = document.querySelectorAll<HTMLElement>(
    'button,a,[role=tab],[role=menuitem],[role=menuitemcheckbox]',
  )
  const wanted = [...all].filter((element) =>
    [element.textContent, element.getAttribute('aria-label')].some((said) =>
      said?.trim().startsWith(text),
    ),
  )
  return wanted.find((element) => element.offsetParent !== null) ?? null
}

/** A press as the terminal's own menus want it: they open on the way down. */
function press(element: HTMLElement) {
  const { left, top, width, height } = element.getBoundingClientRect()
  const at = {
    bubbles: true,
    cancelable: true,
    button: 0,
    clientX: left + width / 2,
    clientY: top + height / 2,
  }
  const pointer = { ...at, pointerId: 1, pointerType: 'mouse', isPrimary: true }
  element.dispatchEvent(new PointerEvent('pointerdown', pointer))
  element.dispatchEvent(new MouseEvent('mousedown', at))
  element.dispatchEvent(new PointerEvent('pointerup', pointer))
  element.dispatchEvent(new MouseEvent('mouseup', at))
  element.click()
}
const pressNamed = async (text: string) =>
  press(await until(() => named(text), `"${text}"`))

/** The menu of the panel that is open. */
async function menu() {
  const panel = document
    .querySelector('[data-web-stage]')
    ?.closest('[data-pane-id],section')
  const more = panel?.querySelector<HTMLElement>('button[aria-label="More"]')
  if (more) press(more)
  await until(() => named('Its own window'), 'the menu')
}

const closeMenu = () =>
  document.body.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
  )

async function goTo(address: string) {
  const row = await until(
    () => document.querySelector<HTMLElement>('.cursor-text'),
    'the address row',
  )
  row.click()
  const field = await until(
    () =>
      document.querySelector<HTMLInputElement>(
        'input[aria-label="Address or words"]',
      ),
    'the address field',
  )
  const { set } = Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    'value',
  )!
  set!.call(field, address)
  field.dispatchEvent(new Event('input', { bubbles: true }))
  await sleep(300)
  field.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }),
  )
}

/** The mouse on the one thing to press on a website, wherever that is. */
async function clickIn(page: string) {
  const { target, width } = await beatWhere(
    page,
    (b) => b.target !== null,
    'something to press',
  )
  const stage = document
    .querySelector('[data-web-stage]')!
    .getBoundingClientRect()
  const app = (
    window as unknown as {
      __TAURI_INTERNALS__: {
        invoke: <T>(command: string, args: object) => Promise<T>
      }
    }
  ).__TAURI_INTERNALS__
  const label = { label: 'main' }
  const corner = await app.invoke<{ x: number; y: number }>(
    'plugin:window|inner_position',
    label,
  )
  const scale = await app.invoke<number>('plugin:window|scale_factor', label)
  const small = stage.width / width
  await post('/click', {
    x: corner.x + (stage.left + target!.x * small) * scale,
    y: corner.y + (stage.top + target!.y * small) * scale,
    scale,
  })
}

/** What a new profile is asked and shown before anything else. */
async function firstVisit() {
  for (const answer of ['No thanks', "Don't show section tips"]) {
    const button = await until(() => named(answer), answer, 12_000).catch(
      () => null,
    )
    if (button) press(button)
    await sleep(600)
  }
}

const board = {
  version: 1,
  columns: [
    ['chart', 50],
    ['web', 30],
    ['trade-entry', 20],
  ].map(([type, widthPercent]) => ({
    id: `col-${type}`,
    widthPercent,
    cells: [
      {
        id: `cell-${type}`,
        heightPercent: 100,
        activeTabIndex: 0,
        panes: [
          {
            id: `pane-check-${type}`,
            type,
            ...(type === 'web' && { overrides: { url: `${HOST}/feed` } }),
          },
        ],
      },
    ],
  })),
}

const steps: Array<[string, () => Promise<unknown>]> = [
  [
    'A website opens in the panel and fills it',
    async () => {
      const now = await beatWhere('feed', fillsPanel, 'the first website')
      return `${now.width} px in a panel of ${stageWidth()} px`
    },
  ],
  [
    'A website cannot ask the app for a key',
    async () => {
      const { key } = await beatWhere('feed', (b) => b.key !== '', 'its answer')
      if (!key.startsWith('refused')) throw new Error(key)
      return key
    },
  ],
  [
    'The terminal reads the page: its tab has its name',
    async () => {
      await until(() => named('Feed for the check'), 'the name')
      await picture('1-open')
    },
  ],
  [
    'The coins of the page are listed',
    async () => {
      const coin = await until(
        () =>
          [...document.querySelectorAll('button')].find((button) =>
            /^\W*SOL\b/.test(button.textContent.trim()),
          ),
        'SOL',
        40_000,
      )
      return coin.textContent
    },
  ],
  [
    'A menu lies over the page',
    async () => {
      await menu()
      await until(
        () =>
          document.querySelector<HTMLImageElement>('[data-web-stage] img')
            ?.naturalWidth,
        'a picture in place of the page',
      )
      await sleep(500)
      await picture('2-menu')
    },
  ],
  [
    'Dark pages',
    async () => {
      const item = named('Dark pages')
      if (!item) {
        closeMenu()
        return 'not offered on this system'
      }
      const { dark } = await until(() => beat('feed'), 'the website')
      press(item)
      await beatWhere('feed', (b) => b.dark !== dark, 'the other look')
      return dark ? 'dark to light' : 'light to dark'
    },
  ],
  [
    'A link to a new tab opens one in the panel',
    async () => {
      closeMenu()
      await sleep(400)
      await clickIn('feed')
      await beatWhere('second', fillsPanel, 'the second website')
      await until(() => named('Second page'), 'its tab')
      await picture('3-new-tab')
    },
  ],
  [
    'The chart says when the post you can see was written',
    async () => {
      await goTo(`${HOST}/channel`)
      const tab = await until(() => named('Channel '), 'the channel')
      const at = Number(/\d{13}/.exec(tab.textContent)?.[0])
      const time = new Intl.DateTimeFormat('en', {
        hour: '2-digit',
        minute: '2-digit',
      }).format(at)
      const mark = await until(
        () => document.querySelector('[data-page-mark]'),
        'the mark on the chart',
      )
      const words = mark.textContent
      if (!words.includes(time)) throw new Error(`${words}, and not ${time}`)
      await sleep(600)
      await picture('3-written')
      return words
    },
  ],
  [
    'An address that is typed opens',
    async () => {
      await goTo(`${HOST}/video`)
      await beatWhere('video', (b) => fillsPanel(b) && b.playing, 'the video')
      await until(() => named('Video for the check'), 'its tab')
    },
  ],
  [
    'A video goes on under a menu',
    async () => {
      // Only a video that can be heard follows by itself later on, and turning
      // the sound on takes a press.
      await clickIn('video')
      const before = await beatWhere('video', (b) => b.heard, 'the sound')
      await menu()
      await sleep(2500)
      const during = await until(() => beat('video'), 'the video')
      closeMenu()
      const after = await beatWhere(
        'video',
        (b) => b.playing && b.time !== during.time,
        'the video after it',
      )
      const times = [before, during, after].map((b) => b.time.toFixed(1))
      if (!during.playing) throw new Error(`it stopped: ${times.join(', ')} s`)
      return `${times.join(', ')} s`
    },
  ],
  [
    'A video goes on in the corner of another page',
    async () => {
      await until(() => named('Keep watching in the corner'), 'the video seen')
      const before = await beatWhere('video', (b) => b.playing, 'the video')
      await sleep(1500)
      await pressNamed('Pairs')
      await until(() => named('Back to the board'), 'the corner')
      const room = await until(
        () => document.querySelector('aside [data-web-stage]')?.clientWidth,
        'the room for it',
      )
      const now = await beatWhere(
        'video',
        (b) =>
          b.playing &&
          b.time !== before.time &&
          Math.abs(b.width - room) < 3 &&
          !document.querySelector('aside [data-web-stage] img'),
        'the video in the corner',
      )
      await sleep(600)
      await picture('4-corner')
      return `${now.width} px`
    },
  ],
  [
    'Back to the board',
    async () => {
      await pressNamed('Back to the board')
      await until(() => location.pathname === PAIR, 'the chart')
      await until(stageWidth, 'the panel')
      await beatWhere('video', (b) => fillsPanel(b) && b.playing, 'the video')
      await picture('5-back')
    },
  ],
  [
    'A window of its own, and back',
    async () => {
      const before = await until(() => beat('video'), 'the video')
      await menu()
      await pressNamed('Its own window')
      await until(() => named('Bring it back'), 'the panel without its page')
      const now = await beatWhere(
        'video',
        (b) => b.width !== before.width && b.playing,
        'the video in its window',
      )
      await sleep(600)
      await picture('6-window')
      await pressNamed('Bring it back')
      await beatWhere('video', fillsPanel, 'the video in the panel')
      return `${now.width} px`
    },
  ],
  [
    'A fake address does not open',
    async () => {
      await goTo('https://krakem.com/')
      await until(
        () => document.body.textContent.includes('This is not Kraken'),
        'the warning',
      )
      await picture('7-fake')
    },
  ],
  [
    'Websites forget when they are told to',
    async () => {
      const visits = async () =>
        (await (await fetch(`${HOST}/visits`)).json()) as Array<Visit>
      const told = () =>
        document.body.textContent.includes('The sites have forgotten you')
      // Six times: it once worked only most of the time.
      const rounds = [1, 2, 3, 4, 5, 6]
      const stillKnown: Array<number> = []
      for (const round of rounds) {
        const to = `/feed?round=${round}`
        const visitsTo = async () => (await visits()).filter((v) => v.to === to)
        await goTo(HOST + to)
        await until(
          async () => (await visitsTo()).some((visit) => visit.known),
          `the cookie of round ${round}`,
        )
        await until(() => !told(), 'the last answer to go')
        await menu()
        const forget = named('Forget what sites saved')
        if (!forget) return 'not offered on this system'
        press(forget)
        const again = await until(() => named('Press again'), 'the question')
        const before = (await visitsTo()).length
        press(again)
        // The panel opens its page again by itself. That first visit has to be
        // a stranger's: it leaves a new cookie for every later one.
        const [first] = await until(async () => {
          const since = (await visitsTo()).slice(before)
          return since.length > 0 ? since : null
        }, 'the page to come back')
        await until(told, 'the answer')
        if (first.known) stillKnown.push(round)
      }
      const all = (await visits())
        .filter((v) => v.to.includes('?round='))
        .map((v) => (v.known ? 'known' : 'new'))
        .join(', ')
      if (stillKnown.length > 0) {
        throw new Error(`Still known in round ${stillKnown.join(', ')}: ${all}`)
      }
      return all
    },
  ],
  [
    'A second window opens while a page is open',
    async () => {
      await pressNamed('New window')
      await until(
        async () => (await fetch(`${HOST}/second-window`)).ok,
        'the second window',
      )
      await sleep(1500)
      await picture('8-second-window')
    },
  ],
]

async function run() {
  if (location.pathname.includes('splash')) return
  // A profile that was here before is not a second window of this run.
  const thisRun = await (await fetch(`${HOST}/run`)).text()
  if (localStorage.getItem(STEP) === thisRun && !sessionStorage.getItem(STEP)) {
    await post('/second-window', {})
    return
  }
  if (!sessionStorage.getItem(STEP)) {
    sessionStorage.setItem(STEP, 'started')
    localStorage.setItem(STEP, thisRun)
    // It looks for buttons by their English words.
    localStorage.setItem('pairlens:language', '"en"')
    localStorage.setItem('pairlens:terminal.layout', JSON.stringify(board))
    location.replace(PAIR)
    return
  }
  await firstVisit()
  for (const [check, step] of steps) {
    try {
      await say(check, true, (await step()) ?? '')
    } catch (error) {
      await picture(`failed-${check.replace(/\W+/g, '-')}`)
      await say(check, false, error)
    }
  }
  await post('/done', {})
}

void run().catch((error) => say('The check itself', false, error))
