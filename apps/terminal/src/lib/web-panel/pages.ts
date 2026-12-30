// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The websites that are open, whatever is on screen.
 *
 * A page belongs to its panel and not to the component that draws it. Another
 * tab on top, another board, a panel on its way to the other side: the page
 * stays as it was, with its scroll, its sign-in and its half-written reply,
 * and is only shown and hidden. It ends when its panel is closed, or when it
 * has been out of sight for so long that its memory is better spent.
 *
 * A page is a window of the system laid over the board, so it has to be told
 * where to be, and to leave when the terminal draws something over it. While
 * it is gone a picture of it stands in its place, so a menu opens over the
 * page the way it opens over anything else.
 */
import { create } from 'zustand'

import { hostOf } from './address'
import { desktopBridge } from './bridge'
import { clippersOf, isCovered, visiblePart } from './covered'
import { readPage, readWords } from './reading'
import type {
  Abilities,
  FakeAddress,
  PageNews,
  Place,
  Step,
  WebBridge,
} from './bridge'
import type { PageReading, PageWords } from './reading'

/** Sites start to break below this. A narrower panel gets a smaller page. */
const FITS_FROM = 430
const SMALLEST = 0.6
/** A picture older than this is of something else by now. */
const FRESH_MS = 1500
/** Past the way back that a closed panel offers. */
export const CLOSED_KEEPS_MS = 12_000
/** Out of sight and silent for this long, a page is put to sleep. */
export const SLEEPS_AFTER_MS = 10 * 60_000
/** Each page is a browser of its own, with the memory of one. */
export const MOST_AWAKE = 6

export type WebPage = {
  id: string
  url: string
  title: string
  icon: string
  loading: boolean
  back: boolean
  forward: boolean
  /** What it was opened about. A page that is about something follows it. */
  follows: string | null
  /** An address that pretends to be somebody else, instead of the page. */
  fake: FakeAddress | null
  /** It could not be opened at all. */
  failed: boolean
  /** It is in a window of its own, and whether that stays on top. */
  windowed: { onTop: boolean } | null
  /** A picture of it, while the page itself is out of the way. */
  still: string | null
  reading: PageReading | null
}

type Corner = {
  id: string
  /** Sent there by a tab that was put on top, so opening the tab ends it. */
  byItself: boolean
}

type WebPagesState = {
  pages: Record<string, WebPage>
  corner: Corner | null
  abilities: Abilities
  /** Links that asked for a tab of their own, for the board to open. */
  tabs: Array<{ from: string; url: string }>
  /** A panel somebody wants to see, which may be behind another tab. */
  wanted: string | null
  /** Files that arrived, for the terminal to say so. */
  files: Array<{ name: string; ok: boolean }>
}

export const useWebPages = create<WebPagesState>(() => ({
  pages: {},
  corner: null,
  abilities: { ownStore: false, dark: false },
  tabs: [],
  wanted: null,
  files: [],
}))

/** What the desktop app has of a page, and where it was last told to be. */
type Body = {
  id: string
  /** Its panel, while that is on screen. */
  home: HTMLElement | null
  around: Array<Element>
  aroundOf: HTMLElement | null
  /** The desktop app has it. */
  born: boolean
  /** Where it was sent, until it is on its way there. */
  going: string | null
  asked: Promise<void>
  /** What it is told about its size, one thing after another. */
  told: Promise<void>
  place: Place | null
  seen: string
  shown: boolean
  leaving: boolean
  picture: { url: string; at: number } | null
  taking: Promise<void> | null
  zoom: number
  awayAt: number | null
  ending: ReturnType<typeof setTimeout> | null
  /** Its panel was closed, and only its own window is left of it. */
  orphan: boolean
}

export type PagesEnv = {
  bridge: WebBridge
  now: () => number
  dark: () => boolean
  ground: () => [number, number, number]
  /** How big somebody likes a site, on top of what fits. */
  zoomOf: (host: string) => number
}

const same = (a: Place | null, b: Place) =>
  a !== null &&
  a.x === b.x &&
  a.y === b.y &&
  a.width === b.width &&
  a.height === b.height

export class WebPages {
  private readonly bodies = new Map<string, Body>()
  /** The page of the terminal each panel is on, for the way back to it. */
  private readonly homes = new Map<string, string>()
  private cornerStage: HTMLElement | null = null
  private swept: Promise<void> | null = null
  private started: Promise<void> | null = null
  private forgetting: Promise<void> | null = null
  private frame = 0
  private busyUntil = 0
  private lastPointer = 0

  constructor(private readonly env: PagesEnv) {}

  // ── State ─────────────────────────────────────────────────────────

  get(id: string): WebPage | undefined {
    return useWebPages.getState().pages[id]
  }

  private patch(id: string, change: Partial<WebPage>) {
    const { pages } = useWebPages.getState()
    const page = pages[id]
    if (!page) return
    const keys = Object.keys(change) as Array<keyof WebPage>
    if (keys.every((key) => page[key] === change[key])) return
    useWebPages.setState({ pages: { ...pages, [id]: { ...page, ...change } } })
  }

  private drop(id: string) {
    const { [id]: _, ...pages } = useWebPages.getState().pages
    useWebPages.setState({ pages })
  }

  // ── Starting ──────────────────────────────────────────────────────

  /**
   * A reload of the terminal leaves its pages behind, on top of a board that
   * no longer knows them. Called when the terminal starts, page or no page.
   */
  sweep(): Promise<void> {
    this.swept ??= this.env.bridge.closeAll().catch(() => {})
    return this.swept
  }

  private start(): Promise<void> {
    this.started ??= (async () => {
      const { bridge } = this.env
      await this.sweep()
      await bridge.listen((news) => this.hear(news))
      useWebPages.setState({ abilities: await bridge.abilities() })
      if (typeof window === 'undefined') return
      const wake = () => this.wake()
      window.addEventListener('scroll', wake, true)
      window.addEventListener('resize', wake)
      window.addEventListener('pointerdown', wake, true)
      window.addEventListener('pointerup', wake, true)
      window.addEventListener('keydown', wake, true)
      window.addEventListener('pointermove', () => this.pointed(), {
        capture: true,
        passive: true,
      })
      // Menus, dialogs and messages are hung next to the app, not in it.
      new MutationObserver(wake).observe(document.body, { childList: true })
      setInterval(() => this.lookAll(), 250)
      setInterval(() => this.tick(), 1000)
    })()
    return this.started
  }

  // ── Opening ───────────────────────────────────────────────────────

  /**
   * Open an address in a panel. The first time makes its page; after that the
   * same page goes there, so its own "back" leads back.
   */
  async open(id: string, url: string, follows: string | null = null) {
    const before = this.get(id)
    const windowed = before?.windowed ?? null
    useWebPages.setState((state) => ({
      pages: {
        ...state.pages,
        [id]: {
          id,
          url,
          title: '',
          icon: before && hostOf(before.url) === hostOf(url) ? before.icon : '',
          loading: windowed === null,
          back: before?.back ?? false,
          forward: before?.forward ?? false,
          follows,
          fake: null,
          failed: false,
          windowed,
          still: before?.still ?? null,
          reading: null,
        },
      },
    }))
    if (windowed) {
      // Its own window follows the chart like the panel does.
      await this.env.bridge.window(id, url, '', this.env.dark()).catch(() => {})
      return
    }
    const body = this.bodyOf(id)
    const step = body.asked.then(() => this.bring(body, url))
    body.asked = step.catch(() => {})
    await body.asked
    this.wake()
  }

  private bodyOf(id: string): Body {
    let body = this.bodies.get(id)
    if (!body) {
      body = {
        id,
        home: null,
        around: [],
        aroundOf: null,
        born: false,
        going: null,
        asked: Promise.resolve(),
        told: Promise.resolve(),
        place: null,
        seen: '',
        shown: false,
        leaving: false,
        picture: null,
        taking: null,
        zoom: 1,
        awayAt: this.env.now(),
        ending: null,
        orphan: false,
      }
      this.bodies.set(id, body)
    }
    return body
  }

  private async bring(body: Body, url: string) {
    const { bridge } = this.env
    await this.start()
    // A site opened now would still know them.
    if (!body.born) await this.forgetting?.catch(() => {})
    if (this.bodies.get(body.id) !== body) return
    try {
      if (body.born) {
        body.going = url
        body.zoom = this.zoomFor(body, url)
        await this.tell(body, () => bridge.zoom(body.id, body.zoom))
        await bridge.go(body.id, url)
        return
      }
      const place = this.measure(body)?.place ?? body.place ?? FIRST_PLACE
      body.zoom = this.zoomFor(body, url, place)
      await bridge.open({
        id: body.id,
        url,
        place,
        // It shows itself once it is known that nothing lies over it.
        visible: false,
        dark: this.env.dark(),
        zoom: body.zoom,
        ground: this.env.ground(),
      })
      body.born = true
      if (this.bodies.get(body.id) !== body) {
        // Nobody is left to show it, or to close it later.
        void bridge.close(body.id).catch(() => {})
        return
      }
      body.place = place
      body.shown = false
      this.keepFew()
    } catch (error) {
      body.going = null
      const said = String(error)
      if (said.includes('gone')) {
        body.born = false
        await this.bring(body, url)
        return
      }
      const fake = said.includes('refused')
        ? await bridge.fake(url).catch(() => null)
        : null
      if (fake) this.patch(body.id, { fake: { url, ...fake }, loading: false })
      else {
        console.warn('[web panel] a page could not be opened:', said)
        this.patch(body.id, { failed: true, loading: false })
      }
    }
  }

  /** Somebody read the notice and wants to go there all the same. */
  async openAnyway(id: string) {
    const page = this.get(id)
    if (!page?.fake) return
    const { url } = page.fake
    await this.env.bridge.trust(url)
    await this.open(id, url)
  }

  /** The notice is gone and the page is where it was before the bad link. */
  leaveFake(id: string) {
    this.patch(id, { fake: null })
    this.wake()
  }

  step(id: string, step: Step) {
    if (step === 'reload') this.patch(id, { loading: true })
    void this.env.bridge.step(id, step).catch(() => {})
  }

  // ── Panels ────────────────────────────────────────────────────────

  /** The panel is on screen, and this is the room it has for its page. */
  attach(id: string, home: HTMLElement): () => void {
    const body = this.bodyOf(id)
    body.home = home
    body.awayAt = null
    const { corner } = useWebPages.getState()
    if (corner?.id === id && corner.byItself) void this.leaveCorner()
    const watch =
      typeof ResizeObserver === 'undefined'
        ? null
        : new ResizeObserver(() => this.wake())
    watch?.observe(home)
    this.wake()
    return () => {
      watch?.disconnect()
      if (body.home !== home) return
      body.home = null
      body.awayAt = this.env.now()
      if (this.stageOf(body)) return
      this.hide(body)
      // Its panel may only be moving, or being closed. Both are known by then.
      setTimeout(() => {
        if (body.home || body.ending || !this.isPlaying(id)) return
        void this.toCorner(id, true)
      }, 60)
    }
  }

  livesOn(id: string, pathname: string) {
    this.homes.set(id, pathname)
  }

  homeOf(id: string): string | null {
    return this.homes.get(id) ?? null
  }

  /** The panel was closed. Its page waits a little, for whoever changes their mind. */
  closed(id: string) {
    const body = this.bodies.get(id)
    if (!body) {
      this.drop(id)
      return
    }
    if (body.ending) return
    if (useWebPages.getState().corner?.id === id) {
      useWebPages.setState({ corner: null })
    }
    // Its own window has a close button of its own, and somebody reading it.
    body.orphan = true
    if (this.get(id)?.windowed) return
    this.step(id, 'pause')
    this.hide(body)
    body.ending = setTimeout(() => {
      this.end(body)
      this.drop(id)
    }, CLOSED_KEEPS_MS)
  }

  /** And it was put back. */
  reopened(id: string) {
    const body = this.bodies.get(id)
    if (body) body.orphan = false
    if (!body?.ending) return
    clearTimeout(body.ending)
    body.ending = null
    this.wake()
  }

  private end(body: Body) {
    if (body.ending) clearTimeout(body.ending)
    if (body.picture) URL.revokeObjectURL(body.picture.url)
    this.bodies.delete(body.id)
    this.patch(body.id, { still: null, reading: null })
    if (body.born) void this.env.bridge.close(body.id).catch(() => {})
  }

  /** A page nobody has seen for a while. It comes back where it was. */
  private sleep(body: Body) {
    const page = this.get(body.id)
    this.end(body)
    if (page) this.drop(body.id)
  }

  private isPlaying(id: string): boolean {
    const video = this.get(id)?.reading?.video
    return Boolean(video?.playing && !video.muted)
  }

  private keepFew() {
    const away = [...this.bodies.values()]
      .filter((body) => body.born && !this.stageOf(body) && !body.ending)
      .sort((a, b) => (a.awayAt ?? 0) - (b.awayAt ?? 0))
    let awake = [...this.bodies.values()].filter((body) => body.born).length
    for (const body of away) {
      if (awake <= MOST_AWAKE) return
      this.sleep(body)
      awake--
    }
  }

  // ── The corner ────────────────────────────────────────────────────

  setCornerStage(stage: HTMLElement | null) {
    this.cornerStage = stage
    this.wake()
  }

  /** Put the video of a page in the corner of the screen. False without one. */
  async toCorner(id: string, byItself = false): Promise<boolean> {
    const body = this.bodies.get(id)
    if (!body?.born) return false
    const taken = useWebPages.getState().corner
    if (taken && taken.id !== id) {
      // A tab put on top never takes the place of what was put there by hand.
      if (byItself) return false
      this.closeCorner()
    }
    const there = await this.env.bridge.corner(id, true).catch(() => false)
    if (!there) return false
    // Opened again in the meantime.
    if (byItself && body.home) {
      void this.env.bridge.corner(id, false).catch(() => {})
      return false
    }
    this.dropPicture(body)
    useWebPages.setState({ corner: { id, byItself } })
    body.awayAt = null
    this.setZoom(body, 1)
    this.wake()
    return true
  }

  /** The video goes back into its page, and the page into its panel. */
  async leaveCorner() {
    const { corner } = useWebPages.getState()
    if (!corner) return
    useWebPages.setState({ corner: null })
    const body = this.bodies.get(corner.id)
    await this.env.bridge.corner(corner.id, false).catch(() => {})
    if (!body) return
    this.dropPicture(body)
    if (!body.home) {
      body.awayAt = this.env.now()
      this.hide(body)
    }
    this.refit(body)
    this.wake()
  }

  /** Enough of it: silent, and out of the way. */
  closeCorner() {
    const { corner } = useWebPages.getState()
    if (!corner) return
    this.step(corner.id, 'pause')
    void this.leaveCorner()
  }

  // ── A window of its own ───────────────────────────────────────────

  /** Take a page out of its panel, into a window of its own. */
  async toWindow(id: string, title: string) {
    const page = this.get(id)
    const body = this.bodies.get(id)
    if (!page || !body || page.fake) return
    await this.start()
    await this.env.bridge.window(id, page.url, title, this.env.dark())
    // One page, not two: the other one would go on playing underneath.
    if (body.born) void this.env.bridge.close(id).catch(() => {})
    body.born = false
    body.shown = false
    body.leaving = false
    if (useWebPages.getState().corner?.id === id) {
      useWebPages.setState({ corner: null })
    }
    this.patch(id, { windowed: { onTop: true }, still: null, reading: null })
  }

  windowOnTop(id: string, onTop: boolean) {
    this.patch(id, { windowed: { onTop } })
    void this.env.bridge.windowTop(id, onTop).catch(() => {})
  }

  windowTitle(id: string, title: string) {
    void this.env.bridge.windowTitle(id, title).catch(() => {})
  }

  /** Back into the panel, on the page the window was on. */
  async fromWindow(id: string) {
    const page = this.get(id)
    if (!page?.windowed) return
    const url = await this.env.bridge.windowClose(id).catch(() => '')
    await this.home(id, url)
  }

  private async home(id: string, url: string) {
    const page = this.get(id)
    if (!page) return
    this.patch(id, { windowed: null })
    const body = this.bodies.get(id)
    if (body?.home) await this.open(id, url || page.url, page.follows)
    else {
      // Nobody is looking at its panel. It opens again when somebody does.
      if (body) this.end(body)
      this.drop(id)
    }
  }

  // ── Size and colours ──────────────────────────────────────────────

  private zoomFor(body: Body, url: string, place = body.place): number {
    const width = place?.width ?? FITS_FROM
    const fits = Math.min(1, Math.max(SMALLEST, width / FITS_FROM))
    return Math.round(fits * this.env.zoomOf(hostOf(url)) * 100) / 100
  }

  /**
   * The desktop app does not keep two calls in order. A page back from the
   * corner heard of its old size and of the new one at the same moment, and
   * kept the letters of the old one. So the next call waits for the last one,
   * and what is out of date by then is left out.
   */
  private tell(body: Body, say: () => Promise<void> | void): Promise<void> {
    const said = body.told.then(say)
    body.told = said.catch(() => {})
    return said
  }

  private setZoom(body: Body, zoom: number) {
    if (Math.abs(body.zoom - zoom) < 0.01) return
    body.zoom = zoom
    void this.tell(body, () => {
      if (body.zoom === zoom) return this.env.bridge.zoom(body.id, zoom)
    }).catch(() => {})
  }

  private refit(body: Body) {
    const page = this.get(body.id)
    if (!page || !body.born) return
    const { corner } = useWebPages.getState()
    if (corner?.id === body.id) return
    this.setZoom(body, this.zoomFor(body, page.url))
  }

  /** Somebody changed how big they like a site. */
  zoomChanged() {
    for (const body of this.bodies.values()) this.refit(body)
  }

  darkChanged() {
    void this.env.bridge.dark(this.env.dark()).catch(() => {})
  }

  /** Signed out everywhere, and every page closed. Done when it is done. */
  forget(): Promise<void> {
    this.forgetting ??= this.forgetAll().finally(() => {
      this.forgetting = null
    })
    return this.forgetting
  }

  private async forgetAll() {
    for (const body of [...this.bodies.values()]) this.end(body)
    useWebPages.setState({ pages: {}, corner: null })
    await this.env.bridge.forget()
  }

  // ── Where it is ───────────────────────────────────────────────────

  private stageOf(body: Body): HTMLElement | null {
    const { corner } = useWebPages.getState()
    if (corner?.id === body.id) return this.cornerStage
    return body.ending ? null : body.home
  }

  private measure(body: Body): { place: Place; show: boolean } | null {
    const stage = this.stageOf(body)
    if (!stage?.isConnected) return null
    if (body.aroundOf !== stage) {
      body.aroundOf = stage
      body.around = clippersOf(stage)
    }
    const own = stage.getBoundingClientRect()
    const { box, whole } = visiblePart(
      own,
      body.around.map((element) => element.getBoundingClientRect()),
    )
    const place: Place = {
      x: Math.round(box.left),
      y: Math.round(box.top),
      width: Math.round(box.right - box.left),
      height: Math.round(box.bottom - box.top),
    }
    const page = this.get(body.id)
    const show =
      whole &&
      place.width > 60 &&
      place.height > 40 &&
      page !== undefined &&
      !page.fake &&
      !page.failed &&
      // In the hand, or something is being dragged and must not get stuck.
      !stage.closest('[data-air]') &&
      !document.querySelector('[data-slot="drag-overlay"]') &&
      !isCovered(stage, box)
    return { place, show }
  }

  /** Something may have moved. Look at every frame until it has settled. */
  wake() {
    if (typeof requestAnimationFrame === 'undefined') return
    this.busyUntil = this.env.now() + 450
    if (this.frame || this.bodies.size === 0) return
    const next = () => {
      this.frame = 0
      this.lookAll()
      if (this.env.now() < this.busyUntil) {
        this.frame = requestAnimationFrame(next)
      }
    }
    this.frame = requestAnimationFrame(next)
  }

  private lookAll() {
    for (const body of this.bodies.values()) this.look(body)
  }

  private look(body: Body) {
    if (!body.born) return
    const now = this.measure(body)
    if (!now) return
    const seen = Object.values(now.place).join()
    const still = seen === body.seen
    body.seen = seen
    if (!now.show) {
      if (body.shown && !body.leaving) void this.stepAside(body)
      return
    }
    if (body.leaving) return
    if (!body.shown) {
      // Not while it is still sliding into its place.
      if (!still) return
      body.shown = true
      this.send(body, now.place, true)
      this.refit(body)
      // The page is painted a moment after it is shown.
      setTimeout(() => {
        if (body.shown && !body.leaving) this.patch(body.id, { still: null })
      }, 120)
      return
    }
    if (!same(body.place, now.place)) {
      this.send(body, now.place)
      this.refit(body)
    }
  }

  private send(body: Body, place: Place, visible?: boolean) {
    body.place = place
    void this.tell(body, () => {
      const isOld = body.place !== place && visible === undefined
      if (!isOld) return this.env.bridge.place(body.id, place, visible)
    }).catch((error) => {
      if (!String(error).includes('gone')) return
      // Closed behind our back. The next look at it opens a new one.
      body.born = false
      body.shown = false
      const page = this.get(body.id)
      if (page) void this.open(body.id, page.url, page.follows)
    })
  }

  private hide(body: Body) {
    if (!body.shown && !body.leaving) return
    body.shown = false
    body.leaving = false
    body.seen = ''
    // A hidden page stops its video on Linux, so one that plays only moves out
    // of sight, past the left edge of the window. Without a panel in view it
    // has to be heard to be worth that.
    const video = this.get(body.id)?.reading?.video
    const goesOn = video?.playing && (this.stageOf(body) || !video.muted)
    if (goesOn && body.place) {
      this.send(body, { ...body.place, x: -body.place.width - 50 })
      return
    }
    void this.tell(body, () =>
      this.env.bridge.place(body.id, null, false),
    ).catch(() => {})
  }

  /** Leave a picture, and only then go: nobody should see a hole. */
  private async stepAside(body: Body) {
    body.leaving = true
    const fresh = () =>
      body.picture !== null && this.env.now() - body.picture.at < FRESH_MS
    if (!fresh()) {
      await Promise.race([
        this.takePicture(body),
        new Promise((done) => setTimeout(done, 400)),
      ])
    }
    if (!body.leaving) return
    this.patch(body.id, { still: body.picture?.url ?? null })
    await painted()
    if (!body.leaving) return
    body.leaving = false
    // It may be over already: a menu that was opened and closed at once.
    if (this.measure(body)?.show) {
      this.patch(body.id, { still: null })
      return
    }
    this.hide(body)
    this.wake()
  }

  private takePicture(body: Body): Promise<void> {
    body.taking ??= this.env.bridge
      .picture(body.id)
      .then((bytes) => {
        if (bytes.byteLength === 0) return
        const old = body.picture?.url
        const png = new Uint8Array(bytes, 0, 1)[0] === 0x89
        body.picture = {
          url: URL.createObjectURL(
            new Blob([bytes], { type: png ? 'image/png' : 'image/jpeg' }),
          ),
          at: this.env.now(),
        }
        if (old && this.get(body.id)?.still !== old) URL.revokeObjectURL(old)
      })
      .catch(() => {})
      .finally(() => {
        body.taking = null
      })
    return body.taking
  }

  /** The page looks different from here on, so its last picture is wrong. */
  private dropPicture(body: Body) {
    const { picture } = body
    body.picture = null
    if (picture && this.get(body.id)?.still !== picture.url)
      URL.revokeObjectURL(picture.url)
  }

  /**
   * The pointer is back over the terminal after a while in a page. What comes
   * next may well be a menu over it, so there is a picture ready by then.
   */
  private pointed() {
    const now = this.env.now()
    const away = now - this.lastPointer > 350
    this.lastPointer = now
    if (!away) return
    for (const body of this.bodies.values()) {
      if (body.shown && !body.leaving) void this.takePicture(body)
    }
  }

  /** The pages somebody can see now. The one in the corner is watched. */
  onScreen(): Array<WebPage> {
    return [...this.bodies.values()]
      .filter((body) => body.born && this.stageOf(body))
      .flatMap((body) => this.get(body.id) ?? [])
      .filter((page) => !page.fake && !page.failed)
  }

  wordsOf(id: string): Promise<PageWords | null> {
    return this.env.bridge.text(id).then(readWords, () => null)
  }

  // ── What is going on in it ────────────────────────────────────────

  private tick() {
    const now = this.env.now()
    for (const body of [...this.bodies.values()]) {
      if (!body.born || body.ending) continue
      if (this.stageOf(body)) {
        if (!document.hidden) void this.read(body)
      } else if (body.awayAt !== null && now - body.awayAt > SLEEPS_AFTER_MS) {
        this.sleep(body)
      }
    }
  }

  private async read(body: Body) {
    const { id } = body
    const said = await this.env.bridge.read(id).catch(() => null)
    const page = this.get(id)
    if (!said || !page || this.bodies.get(id) !== body) return
    const reading = readPage(said.page, this.env.now())
    this.patch(id, { back: said.back, forward: said.forward })
    if (!reading || page.loading || page.fake) return
    this.patch(id, {
      url: reading.url,
      title: reading.title || page.title,
      icon: reading.icon || page.icon,
      reading,
    })
    const { corner } = useWebPages.getState()
    if (corner?.id === id && !reading.video) void this.leaveCorner()
  }

  private hear(news: PageNews) {
    const { id } = news
    const page = this.get(id)
    if (!page) return
    switch (news.kind) {
      case 'started': {
        const body = this.bodies.get(id)
        if (body) body.going = null
        // What the page before it said is over.
        this.patch(id, {
          loading: true,
          url: news.url,
          fake: null,
          reading: null,
        })
        return
      }
      case 'finished': {
        const body = this.bodies.get(id)
        // A page sent away while it was still loading says it is done, too.
        if (body?.going && !sameAddress(body.going, news.url)) return
        if (body) body.going = null
        this.patch(id, { loading: false, url: news.url })
        if (!body) return
        if (useWebPages.getState().corner?.id === id) {
          void this.env.bridge.corner(id, true).then(
            (there) => !there && void this.leaveCorner(),
            () => {},
          )
        }
        void this.read(body)
        this.refit(body)
        this.wake()
        return
      }
      case 'title':
        this.patch(id, { title: news.title })
        return
      case 'fake':
        this.patch(id, {
          fake: { url: news.url, brand: news.brand, real: news.real },
          loading: false,
        })
        this.wake()
        return
      case 'tab':
        useWebPages.setState((state) => ({
          tabs: [...state.tabs, { from: id, url: news.url }],
        }))
        return
      case 'downloadStarted':
        return
      case 'downloadFinished':
        useWebPages.setState((state) => ({
          files: [...state.files, { name: news.name, ok: news.ok }],
        }))
        return
      case 'windowClosed':
        if (page.windowed) void this.home(id, news.url)
        return
    }
  }
}

function sameAddress(a: string, b: string): boolean {
  try {
    return new URL(a).href === new URL(b).href
  } catch {
    return a === b
  }
}

/** Until the panel has been measured. Nobody sees it there. */
const FIRST_PLACE: Place = { x: 0, y: 0, width: 480, height: 640 }

function painted(): Promise<void> {
  if (typeof requestAnimationFrame === 'undefined') return Promise.resolve()
  return new Promise((done) =>
    requestAnimationFrame(() => requestAnimationFrame(() => done())),
  )
}

/** What the running terminal answers. `WebPanelHost` keeps it up to date. */
export const pagesLook: {
  dark: boolean
  ground: [number, number, number]
  zoomOf: (host: string) => number
} = { dark: true, ground: [21, 19, 16], zoomOf: () => 1 }

export const webPages = new WebPages({
  bridge: desktopBridge,
  now: () => Date.now(),
  dark: () => pagesLook.dark,
  ground: () => pagesLook.ground,
  zoomOf: (host) => pagesLook.zoomOf(host),
})
