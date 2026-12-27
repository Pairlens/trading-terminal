// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The pile of messages: bottom left beside the rail, or a phone's top row.
 * Neither place ever covers the button that spends money.
 *
 * What needs you is always in front. The news sits behind it, and the older
 * ones are tucked behind the newest. Pointing at the pile (or tabbing into it)
 * spreads it out and stops the time; so does hiding the window.
 */
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import { useTranslation } from 'react-i18next'
import { Check, X } from 'lucide-react'

import { enter, leave, putBack, throwOut, turn } from './message-motion'
import type { MessageNodes, MessagePlace } from './message-motion'
import type { KeyboardEvent, PointerEvent } from 'react'
import type { Message, MessageAction, MessageStep } from '@/lib/messages'

import { answer, forget, hush, useMessagesStore } from '@/lib/messages'

/** Between two that are spread out, and what a tucked one shows of itself. */
const GAP = 8
const PEEK = 9
const SHRINK = 0.055
const TUCKED_SHOWN = 2

/** On a phone, a message that waits for you folds to one row after this. */
const FOLD_AFTER_MS = 6000
const FOLDED_ROW = 76

const TICK_MS = 100

type Kept = {
  nodes: MessageNodes
  /** What it said, how tall it was, and how much time it has left. */
  said?: Message
  height: number
  left: number
  clock: number
  idle: number
  tucked: boolean
  going: boolean
}

export function Messages({ place }: { place: MessagePlace }) {
  const { t } = useTranslation()
  const messages = useMessagesStore((s) => s.messages)
  const [pointed, setPointed] = useState(false)
  const [focused, setFocused] = useState(false)
  const [folded, setFolded] = useState<ReadonlySet<string>>(new Set())
  const spread = pointed || focused

  const stack = useRef<HTMLElement>(null)
  const kept = useRef(new Map<string, Kept>())
  const stops = useRef(false)
  stops.current = spread

  const register = useCallback((id: string, nodes: MessageNodes) => {
    // Effects run twice in development. The second run must not forget how
    // much time the message has left.
    if (kept.current.get(id)?.nodes.stand === nodes.stand) return
    kept.current.set(id, {
      nodes,
      height: 0,
      left: 0,
      clock: -1,
      idle: 0,
      tucked: false,
      going: false,
    })
  }, [])

  /** Where each one stands, from the newest one that needs you backwards. */
  const lay = useCallback(() => {
    const live = useMessagesStore.getState().messages.filter((m) => !m.leaving)
    const away = place === 'top' ? 1 : -1
    let y = 0
    let z = 60
    for (const pile of [
      live.filter((m) => m.needsYou),
      live.filter((m) => !m.needsYou),
    ]) {
      const front = pile[0] && kept.current.get(pile[0].id)
      if (!front) continue
      const frontHeight = front.nodes.body.offsetHeight
      const start = y
      pile.forEach((message, i) => {
        const it = kept.current.get(message.id)
        if (!it) return
        const { stand, card, body } = it.nodes
        const height = body.offsetHeight
        const tucked = !spread && i > 0
        const back = Math.min(i, TUCKED_SHOWN + 1)
        const scale = tucked ? 1 - back * SHRINK : 1
        const at = tucked ? start + back * PEEK + frontHeight * (1 - scale) : y
        const isNew = it.said === undefined
        if (isNew) stand.style.transition = 'none'
        stand.style.zIndex = String(z--)
        stand.style.transform = `translateY(${away * at}px) scale(${scale})`
        stand.style.opacity = tucked && i > TUCKED_SHOWN ? '0' : '1'
        card.style.height = `${tucked ? frontHeight : height}px`
        stand.toggleAttribute('data-tucked', tucked)
        body.inert = tucked
        it.tucked = tucked
        if (isNew) {
          void stand.offsetWidth
          stand.style.transition = ''
        }
        if (!tucked) y += height + GAP
      })
      if (!spread && pile.length > 1) {
        y += Math.min(pile.length - 1, TUCKED_SHOWN) * PEEK
      }
    }
  }, [place, spread])

  useLayoutEffect(() => {
    const listed = new Set(messages.map((m) => m.id))
    for (const id of kept.current.keys()) {
      if (!listed.has(id)) kept.current.delete(id)
    }
    // The first one opens where there is room, instead of sliding there.
    if (kept.current.size === 1) stepAside(stack.current, place, true)
    lay()
    for (const message of messages) {
      const it = kept.current.get(message.id)
      if (!it) continue
      if (message.leaving) {
        if (it.going) continue
        it.going = true
        const hadFocus = it.nodes.stand.contains(document.activeElement)
        leave(it.nodes, message, place, it.tucked, () => forget(message.id))
        if (hadFocus) {
          const next = messages.find((m) => !m.leaving)
          const node = next && kept.current.get(next.id)?.nodes.stand
          if (node) node.focus({ preventScroll: true })
          else setFocused(false)
        }
        continue
      }
      const was = it.said
      it.said = message
      if (!was) enter(it.nodes, message, place)
      else if (was.revision !== message.revision) {
        turn(it.nodes, was, message, place, it.height)
      }
      if (it.clock !== message.clock) {
        it.clock = message.clock
        it.left = message.ms
        it.idle = 0
      }
      it.height = it.nodes.body.offsetHeight
    }
  }, [messages, folded, lay, place])

  // A message is measured to be placed, so a font that arrives late or a
  // window that changes size has to place them again.
  useEffect(() => {
    let current = true
    void document.fonts.ready.then(() => {
      if (current) lay()
    })
    window.addEventListener('resize', lay)
    return () => {
      current = false
      window.removeEventListener('resize', lay)
    }
  }, [lay])

  const some = messages.length > 0
  useEffect(() => {
    if (!some) return
    let last = performance.now()
    const beat = setInterval(() => {
      const now = performance.now()
      const passed = now - last
      last = now
      stepAside(stack.current, place)
      if (stops.current || document.hidden) return
      for (const message of useMessagesStore.getState().messages) {
        const it = kept.current.get(message.id)
        if (!it || message.leaving) continue
        if (message.stays) {
          if (place !== 'top') continue
          it.idle += passed
          if (
            it.idle > FOLD_AFTER_MS &&
            it.nodes.body.offsetHeight > FOLDED_ROW
          ) {
            setFolded((ids) =>
              ids.has(message.id) ? ids : new Set(ids).add(message.id),
            )
          }
          continue
        }
        it.left -= passed
        const share = Math.max(0, it.left / message.ms)
        it.nodes.card
          .querySelectorAll<HTMLElement>('.msg-drain')
          .forEach((drain) => {
            drain.style.transform = `scaleX(${share})`
          })
        if (it.left <= 0) hush(message.id, 'time')
      }
    }, TICK_MS)
    return () => clearInterval(beat)
  }, [some, place])

  // Alt+T goes to the one that needs you, or the newest.
  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (!event.altKey || event.code !== 'KeyT') return
      const live = useMessagesStore
        .getState()
        .messages.filter((m) => !m.leaving)
      const first = live.find((m) => m.needsYou) ?? live[0]
      const node = first && kept.current.get(first.id)?.nodes.stand
      if (!node) return
      event.preventDefault()
      setFocused(true)
      node.focus({ preventScroll: true })
    }
    document.addEventListener('keydown', onKey, true)
    return () => document.removeEventListener('keydown', onKey, true)
  }, [])

  const unpoint = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(unpoint.current), [])
  // The pointer leaves for the length of a closing gap when a message goes.
  // Without a pause the pile would snap shut under it.
  useEffect(() => {
    if (!some) {
      setPointed(false)
      setFocused(false)
      setFolded((ids) => (ids.size ? new Set() : ids))
    }
  }, [some])

  const walk = (event: KeyboardEvent<HTMLElement>, id: string) => {
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      hush(id, 'closed')
      return
    }
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
    event.preventDefault()
    const row = useMessagesStore
      .getState()
      .messages.filter((m) => !m.leaving)
      .map((m) => kept.current.get(m.id)?.nodes.stand)
      .filter((n): n is HTMLElement => n !== undefined)
      .sort(
        (a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top,
      )
    const from = row.findIndex((n) => n.contains(document.activeElement))
    row[from + (event.key === 'ArrowUp' ? -1 : 1)]?.focus({
      preventScroll: true,
    })
  }

  return (
    <section
      ref={stack}
      aria-label={t('messages.region')}
      aria-live="polite"
      aria-relevant="additions text"
      className="msg-stack"
      data-place={place}
      data-spread={spread ? '' : undefined}
      onPointerEnter={(e) => {
        if (e.pointerType === 'touch') return
        clearTimeout(unpoint.current)
        setPointed(true)
      }}
      onPointerLeave={() => {
        clearTimeout(unpoint.current)
        unpoint.current = setTimeout(() => setPointed(false), 160)
      }}
      onFocus={(e) => {
        if (e.target.matches(':focus-visible')) setFocused(true)
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setFocused(false)
      }}
    >
      {messages.map((message) => (
        <MessageCard
          // One may come back while the last one with its id is still closing.
          key={`${message.id}:${message.born}`}
          message={message}
          place={place}
          folded={place === 'top' && folded.has(message.id)}
          onFold={(fold) =>
            setFolded((ids) => {
              const next = new Set(ids)
              if (fold) next.add(message.id)
              else next.delete(message.id)
              const it = kept.current.get(message.id)
              if (it) it.idle = 0
              return next
            })
          }
          onKeyDown={(event) => walk(event, message.id)}
          register={register}
        />
      ))}
    </section>
  )
}

/**
 * The assistant's window opens in the same corner, and its last line is where
 * you type. A video from the Web panel may play there too, and it stops being
 * drawn under anything that lies on it. Messages stand beside either.
 */
function stepAside(
  stack: HTMLElement | null,
  place: MessagePlace,
  atOnce = false,
): void {
  if (!stack || place === 'top') return
  const inTheWay = [
    ...document.querySelectorAll(
      '[data-assistant-window][data-open], [data-web-corner]',
    ),
  ]
    .map((element) => element.getBoundingClientRect())
    .filter(
      (it) =>
        it.left < stack.offsetLeft + stack.offsetWidth &&
        it.bottom > window.innerHeight - 120 &&
        it.right + stack.offsetWidth + 20 < window.innerWidth,
    )
  const past = Math.max(0, ...inTheWay.map((it) => it.right))
  if (atOnce) stack.style.transition = 'none'
  stack.style.setProperty(
    '--msg-aside',
    past ? `${Math.round(past - 60)}px` : '0px',
  )
  if (atOnce) {
    void stack.offsetWidth
    stack.style.transition = ''
  }
}

type MessageCardProps = {
  message: Message
  place: MessagePlace
  folded: boolean
  onFold: (folded: boolean) => void
  onKeyDown: (event: KeyboardEvent<HTMLElement>) => void
  register: (id: string, nodes: MessageNodes) => void
}

function MessageCard({
  message,
  place,
  folded,
  onFold,
  onKeyDown,
  register,
}: MessageCardProps) {
  const { id } = message
  const stand = useRef<HTMLElement>(null)
  const card = useRef<HTMLDivElement>(null)
  const body = useRef<HTMLDivElement>(null)
  const drag = useRef<{ at: number; since: number; moved: number }>(undefined)

  // Runs before the pile's own layout effect, which needs the nodes.
  useLayoutEffect(() => {
    if (stand.current && card.current && body.current) {
      register(id, {
        stand: stand.current,
        card: card.current,
        body: body.current,
      })
    }
  }, [id, register])

  const nodes = (): MessageNodes | null =>
    stand.current && card.current && body.current
      ? { stand: stand.current, card: card.current, body: body.current }
      : null

  const along = (e: PointerEvent) => (place === 'top' ? e.clientY : e.clientX)

  const grab = (e: PointerEvent<HTMLElement>) => {
    if (e.button !== 0 || (e.target as Element).closest('button')) return
    drag.current = { at: along(e), since: performance.now(), moved: 0 }
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  const pull = (e: PointerEvent<HTMLElement>) => {
    if (!drag.current || !card.current) return
    const by = along(e) - drag.current.at
    // It leaves one way only. The other way it gives a little and holds.
    drag.current.moved = by > 0 ? Math.sqrt(by) * 1.6 : by
    card.current.style.transform = `translate${place === 'top' ? 'Y' : 'X'}(${drag.current.moved}px)`
  }

  const letGo = () => {
    const held = drag.current
    drag.current = undefined
    const box = nodes()
    if (!held || !box || held.moved === 0) return
    const speed = held.moved / (performance.now() - held.since)
    const far =
      held.moved < (place === 'top' ? -26 : -90) ||
      (held.moved < -12 && speed < -0.45)
    if (!far) return putBack(box)
    throwOut(box, place, held.moved, () => forget(id))
    hush(id, 'swiped')
  }

  return (
    <article
      ref={stand}
      role={message.needsYou ? 'alert' : undefined}
      // A download says a new number many times a second.
      aria-live={message.progress === undefined ? undefined : 'off'}
      tabIndex={0}
      className="msg"
      data-look={message.look}
      data-stays={message.stays ? '' : undefined}
      data-folded={folded ? '' : undefined}
      onKeyDown={onKeyDown}
      onPointerDown={grab}
      onPointerMove={pull}
      onPointerUp={letGo}
      onPointerCancel={letGo}
      onClick={(e) => {
        if (place !== 'top' || !message.stays) return
        if ((e.target as Element).closest('button')) return
        onFold(!folded && (body.current?.offsetHeight ?? 0) > FOLDED_ROW)
      }}
    >
      <div ref={card} className="msg-card">
        <div ref={body} className="msg-body">
          <MessageBody message={message} />
        </div>
        {message.progress !== undefined && (
          <div
            className="msg-fill"
            aria-hidden
            inert
            style={{ clipPath: `inset(0 ${100 - message.progress}% 0 0)` }}
          >
            <MessageBody message={message} />
          </div>
        )}
      </div>
    </article>
  )
}

function MessageBody({ message }: { message: Message }) {
  const { t } = useTranslation()
  const beside = message.actions.filter((a) => !a.below)
  const below = message.actions.filter((a) => a.below)
  const Icon = message.icon

  return (
    <>
      <div className="msg-row">
        <span
          className="msg-tile"
          data-shape={
            message.picture ? (message.pictureShape ?? 'coin') : undefined
          }
          style={
            message.color && !message.picture
              ? { background: message.color, color: 'var(--ink)' }
              : undefined
          }
        >
          {message.picture ?? (Icon ? <Icon strokeWidth={2.1} /> : null)}
        </span>
        <div className="msg-text">
          <b className="msg-title">{message.title}</b>
          {message.detail ? (
            <span className="msg-detail">{message.detail}</span>
          ) : null}
        </div>
        <div className="msg-side">
          {message.value ? <em>{message.value}</em> : null}
          {beside.map((action, i) => (
            <MessageButton key={i} id={message.id} action={action} />
          ))}
          <button
            type="button"
            className="msg-close"
            aria-label={t('common.dismiss')}
            onClick={() => hush(message.id, 'closed')}
          >
            <X strokeWidth={2.6} />
          </button>
        </div>
      </div>
      {message.steps?.length ? (
        <ul className="msg-steps">
          {message.steps.map((step) => (
            <StepLine key={step.id} step={step} />
          ))}
        </ul>
      ) : null}
      {below.length > 0 ? (
        <div className="msg-below">
          {below.map((action, i) => (
            <MessageButton key={i} id={message.id} action={action} />
          ))}
        </div>
      ) : null}
    </>
  )
}

function StepLine({ step }: { step: MessageStep }) {
  return (
    <li data-state={step.state}>
      <i aria-hidden>
        {step.state === 'done' ? <Check strokeWidth={3} /> : null}
        {step.state === 'failed' ? <X strokeWidth={3} /> : null}
      </i>
      <span>{step.label}</span>
      {step.value ? <em>{step.value}</em> : null}
    </li>
  )
}

function MessageButton({ id, action }: { id: string; action: MessageAction }) {
  return (
    <button
      type="button"
      className="msg-button"
      data-quiet={action.quiet ? '' : undefined}
      data-drains={action.drains ? '' : undefined}
      onClick={() => answer(id, action)}
    >
      {action.drains ? <span className="msg-drain" aria-hidden /> : null}
      <span>{action.label}</span>
    </button>
  )
}
