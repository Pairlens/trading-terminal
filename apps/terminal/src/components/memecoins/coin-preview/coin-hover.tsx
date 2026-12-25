// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Rest on a coin and its row grows into a closer look at it.
 *
 * It stands on the next column, so the list being read stays in sight, and it
 * keeps still while the pointer goes down that list: only the coin on it
 * changes. The pointer goes through it. A card that had to be avoided on the
 * way to the next row would cost the seconds it is there to save.
 *
 * The keyboard gets the same card: it opens for the row that has the focus,
 * the arrows go up and down the list, C copies the address and Escape closes
 * it.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'

import { Kbd } from '@pairlens/ui/components/ui/kbd'
import { cn } from '@pairlens/ui/lib/utils'
import { CoinHead, CoinRead } from './coin-read'
import { copyCoinAddress, countPreview } from './preview-events'
import { rowOf, standCard, unmark } from './stand-card'
import { chainNameOf } from './verdict-words'
import type { RefObject } from 'react'
import type {
  LaunchpadStage,
  LaunchpadToken,
} from '@pairlens/shared/instrument-types'

import type { Stood } from './stand-card'
import {
  useCoinChart,
  useLegendHolders,
  useLookAlikes,
} from '@/hooks/use-coin-preview'
import { useTick } from '@/hooks/use-tick'
import { truncateAddress } from '@/lib/dex/pool-math'
import { coinKey } from '@/lib/memecoins/coin-key'

/** Long enough that a pointer crossing the board opens nothing. */
const REST_MS = 240
/** Once somebody is reading cards, the next list answers sooner. */
const AGAIN_MS = 120
/** What it takes to get from one row to the next. */
const LEAVE_MS = 90
const COPIED_MS = 1400

type Look = { coin: string; keyboard: boolean }

/** There is one card, whichever of the lists it belongs to. */
let closeOpenOne: (() => void) | null = null
let closedAt = -Infinity

const isTyping = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement &&
  (target.isContentEditable || target.matches('input, textarea, select'))

const coinAt = (target: EventTarget | null): string | null =>
  target instanceof Element
    ? (target.closest<HTMLElement>('[data-coin]')?.dataset.coin ?? null)
    : null

export function CoinHover({
  list,
  rows,
  stage,
}: {
  /** What scrolls. Its rows and blocks carry `data-coin`. */
  list: RefObject<HTMLElement | null>
  rows: ReadonlyArray<LaunchpadToken>
  stage: LaunchpadStage
}) {
  const [look, setLook] = useState<Look | null>(null)
  const [near, setNear] = useState(false)
  const holders = useLegendHolders(rows, near)

  useEffect(() => {
    const element = list.current
    if (!element) return
    let shown: Look | null = null
    /** The row the pointer is on, open or not. */
    let over: string | null = null
    let resting = 0
    let leaving = 0

    const stop = () => {
      window.clearTimeout(resting)
      window.clearTimeout(leaving)
    }
    const hide = () => {
      stop()
      if (!shown) return
      shown = null
      closedAt = performance.now()
      if (closeOpenOne === hide) closeOpenOne = null
      setLook(null)
    }
    const show = (coin: string, keyboard: boolean) => {
      stop()
      if (closeOpenOne !== hide) closeOpenOne?.()
      closeOpenOne = hide
      if (shown?.coin === coin && shown.keyboard === keyboard) return
      shown = { coin, keyboard }
      setLook(shown)
      countPreview(stage, 'desktop')
    }

    const onPointer = (event: PointerEvent) => {
      if (event.pointerType === 'touch' || event.buttons !== 0) return
      // Only a hand takes the card from the keyboard, not a list that moved.
      if (event.type === 'pointerover' && shown?.keyboard) return
      setNear(true)
      const coin = coinAt(event.target)
      if (coin === over) return
      over = coin
      stop()
      if (!coin) {
        leaving = window.setTimeout(hide, LEAVE_MS)
      } else if (shown) {
        show(coin, false)
      } else {
        const lately = closeOpenOne ?? performance.now() - closedAt < 400
        resting = window.setTimeout(
          () => show(coin, false),
          lately ? AGAIN_MS : REST_MS,
        )
      }
    }
    const onLeave = () => {
      over = null
      stop()
      if (shown && !shown.keyboard) {
        leaving = window.setTimeout(hide, LEAVE_MS)
      }
    }
    const onFocus = (event: FocusEvent) => {
      const coin = coinAt(event.target)
      if (!coin || !(event.target as Element).matches(':focus-visible')) return
      setNear(true)
      show(coin, true)
    }
    const onBlur = (event: FocusEvent) => {
      if (element.contains(event.relatedTarget as Node | null)) return
      if (shown?.keyboard) hide()
    }
    /** Something else took over: a dialog, the search, the assistant. */
    const onFocusElsewhere = (event: FocusEvent) => {
      if (!element.contains(event.target as Node)) hide()
    }
    const onScroll = (event: Event) => {
      if (!(event.target as Node).contains(element)) return
      window.clearTimeout(resting)
      // Going down with the arrows scrolls too, and the card comes along.
      if (shown?.keyboard) {
        setLook({ ...shown })
        return
      }
      over = null
      hide()
    }
    const onArrow = (event: KeyboardEvent) => {
      const step =
        event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0
      const coin = step && coinAt(event.target)
      if (!coin || event.altKey || event.ctrlKey || event.metaKey) return
      const all = [...element.querySelectorAll<HTMLElement>('[data-coin]')]
      let at = all.findIndex((row) => row.dataset.coin === coin)
      let link: HTMLElement | null = null
      // A coin that cannot be charted has nothing to put the focus on.
      while (!link && all[(at += step)]) {
        link = all[at].querySelector<HTMLElement>('[data-coin-link]')
      }
      if (!link) return
      event.preventDefault()
      link.focus({ preventScroll: true })
      all[at].scrollIntoView({ block: 'nearest' })
    }
    const onEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || !shown) return
      event.preventDefault()
      event.stopPropagation()
      hide()
    }

    element.addEventListener('pointermove', onPointer)
    // The list can also be scrolled under a pointer that does not move.
    element.addEventListener('pointerover', onPointer)
    element.addEventListener('pointerleave', onLeave)
    element.addEventListener('focusin', onFocus)
    element.addEventListener('focusout', onBlur)
    element.addEventListener('keydown', onArrow)
    document.addEventListener('focusin', onFocusElsewhere)
    window.addEventListener('scroll', onScroll, true)
    window.addEventListener('resize', hide)
    window.addEventListener('keydown', onEscape, true)
    return () => {
      hide()
      element.removeEventListener('pointermove', onPointer)
      element.removeEventListener('pointerover', onPointer)
      element.removeEventListener('pointerleave', onLeave)
      element.removeEventListener('focusin', onFocus)
      element.removeEventListener('focusout', onBlur)
      element.removeEventListener('keydown', onArrow)
      document.removeEventListener('focusin', onFocusElsewhere)
      window.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('resize', hide)
      window.removeEventListener('keydown', onEscape, true)
    }
  }, [list, stage])

  const token = look && rows.find((row) => coinKey(row) === look.coin)
  if (!token || !list.current) return null
  return (
    <CoinCard
      checking={holders.isChecking(token)}
      keyboard={look.keyboard}
      list={list.current}
      stage={stage}
      token={holders.withHolders(token)}
    />
  )
}

function CoinCard({
  checking,
  keyboard,
  list,
  stage,
  token,
}: {
  checking: boolean
  keyboard: boolean
  list: HTMLElement
  stage: LaunchpadStage
  token: LaunchpadToken
}) {
  const now = useTick()
  const chart = useCoinChart(token)
  const lookAlikes = useLookAlikes(token)
  const coin = coinKey(token)

  const box = useRef<HTMLDivElement>(null)
  const card = useRef<HTMLDivElement>(null)
  const veil = useRef<HTMLElement>(null)
  const bridge = useRef<HTMLElement>(null)
  const above = useRef<HTMLElement>(null)
  const below = useRef<HTMLElement>(null)
  const stood = useRef<Stood | null>(null)

  // Every time it is drawn: what it says decides how tall it is, and the row
  // may have moved.
  useLayoutEffect(() => {
    stood.current =
      standCard(
        {
          box: box.current!,
          card: card.current!,
          veil: veil.current!,
          bridge: bridge.current!,
          above: above.current!,
          below: below.current!,
        },
        list,
        coin,
        stood.current,
      ) ?? stood.current
  })
  useEffect(
    () => () => {
      if (stood.current) unmark(stood.current.row)
    },
    [],
  )

  // Read out after the name of the coin that has the focus.
  useEffect(() => {
    const link =
      keyboard && rowOf(list, coin)?.querySelector('[data-coin-link]')
    if (!link) return
    link.setAttribute('aria-describedby', CARD_ID)
    return () => link.removeAttribute('aria-describedby')
  }, [coin, keyboard, list])

  return createPortal(
    <div className="pointer-events-none fixed inset-0 z-[35]">
      <i className="coin-veil absolute" ref={veil} />
      <div className="absolute bg-background p-2.5" ref={box}>
        <div
          className="coin-read pds-float px-3.5 pt-3.5 pb-[13px]"
          id={CARD_ID}
          ref={card}
          role="tooltip"
        >
          <CoinHead now={now} token={token} />
          <CoinRead
            chart={chart}
            checking={checking}
            lookAlikes={lookAlikes}
            now={now}
            token={token}
          />
          {chainNameOf(token) && (
            <CopyKey address={token.address} key={coin} stage={stage} />
          )}
        </div>
      </div>
      <i className="absolute bg-float" ref={bridge} />
      <i className="coin-corner absolute size-2.5" data-end="top" ref={above} />
      <i
        className="coin-corner absolute size-2.5"
        data-end="bottom"
        ref={below}
      />
    </div>,
    document.body,
  )
}

const CARD_ID = 'coin-preview'

/** The one thing you do with a coin from here that is not opening it. */
function CopyKey({
  address,
  stage,
}: {
  address: string
  stage: LaunchpadStage
}) {
  const { t } = useTranslation()
  const [down, setDown] = useState(false)
  const [copied, setCopied] = useState(0)

  useEffect(() => {
    const onDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== 'c' || isTyping(event.target)) return
      if (event.altKey || event.ctrlKey || event.metaKey) return
      event.preventDefault()
      event.stopPropagation()
      setDown(true)
      if (event.repeat) return
      void copyCoinAddress(address, stage, 'desktop').then((done) => {
        if (done) setCopied((n) => n + 1)
      })
    }
    const onUp = () => setDown(false)
    window.addEventListener('keydown', onDown, true)
    window.addEventListener('keyup', onUp, true)
    return () => {
      window.removeEventListener('keydown', onDown, true)
      window.removeEventListener('keyup', onUp, true)
    }
  }, [address, stage])

  useEffect(() => {
    if (copied === 0) return
    const timer = setTimeout(() => setCopied(0), COPIED_MS)
    return () => clearTimeout(timer)
  }, [copied])

  return (
    <p className="mt-[11px] flex items-center gap-2">
      <Kbd
        className={cn(
          down && '[&>kbd]:translate-y-0.5 [&>kbd]:shadow-[0_0_0_var(--lip)]',
        )}
      >
        C
      </Kbd>
      <span className={cn('font-medium', !copied && 'text-quiet')}>
        {t(
          copied ? 'memecoins.preview.copied' : 'memecoins.preview.copyAddress',
        )}
      </span>
      <span className="ml-auto font-mono text-[0.92em] text-quiet">
        {truncateAddress(address, 4, 4)}
      </span>
    </p>
  )
}
