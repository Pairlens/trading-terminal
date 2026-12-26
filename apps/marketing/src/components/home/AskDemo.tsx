// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// The box at the top of Home. It types a request, hands it to a desk, and goes
// on to the next one until somebody takes over. A typed request leads to the
// closest of the six prepared ones, and says so when there is none.
import {
  ArrowUpIcon,
  CheckIcon,
  PickIcon,
  RoundButton,
} from '@pairlens/design-system'
import { cx, hue } from '@pairlens/design-system/classes'
import { reducedMotion } from '@pairlens/design-system/behaviors'
import { useEffect, useRef, useState } from 'react'
import { Desk } from './desks'
import { REQUESTS, understand } from './requests'
import type { KeyboardEvent } from 'react'
import type { Asset } from '@/lib/market'
import { PauseToggle } from '@/components/PauseToggle'
import { ASSISTANTS } from '@/lib/assistants'
import { ASSETS, SNAPSHOT_DATE } from '@/lib/market'
import { useAutoplay, useOnScreen, useScrolledPast } from '@/lib/motion'
import { track } from '@/scripts/analytics-events'

/** How long a desk stays before the next request. */
const TURN_MS = 6200
/** One letter, when the page types by itself and when somebody is waiting. */
const LETTER_MS = { alone: 44, asked: 20 }

interface Asked {
  at: number
  asset: Asset
  text: string
}

function prepared(at: number, asset = REQUESTS[at].asset): Asked {
  return { at, asset, text: REQUESTS[at].ask(ASSETS[asset].name) }
}

const FIRST = prepared(0)

export default function AskDemo() {
  // Requests change only while the box is there to show them being typed, never
  // under somebody who is looking at an answer.
  const box = useRef<HTMLFormElement>(null)
  const visible = useOnScreen(box, 0.4)
  const words = useRef<HTMLDivElement>(null)
  const away = useScrolledPast(words, 56)
  const input = useRef<HTMLTextAreaElement>(null)
  const chips = useRef<HTMLDivElement>(null)
  const [playing, setPlaying] = useAutoplay()
  const [asked, setAsked] = useState<Asked>(FIRST)
  const [letters, setLetters] = useState(FIRST.text.length)
  // The desk on screen follows the request once it is typed.
  const [desk, setDesk] = useState({ ...FIRST, run: 0 })
  const [lost, setLost] = useState(false)
  // `under` keeps the last colour in the box while the new one pours.
  const [pour, setPour] = useState({ under: REQUESTS[0].hue, run: 0 })
  const [assistant, setAssistant] = useState(0)
  const [typed, setTyped] = useState('')

  const settled = letters >= asked.text.length && desk.text === asked.text

  const turnTo = (next: Asked) => {
    if (next.at !== asked.at) {
      setPour((was) => ({ under: REQUESTS[asked.at].hue, run: was.run + 1 }))
    }
    setAsked(next)
  }

  const ask = (next: Asked, how: 'typing' | 'at once') => {
    turnTo(next)
    setLost(false)
    if (how === 'typing' && !reducedMotion()) return setLetters(0)
    setLetters(next.text.length)
    setDesk((was) => ({ ...next, run: was.run + 1 }))
  }

  // Types the request, waits a moment, and shows its desk.
  useEffect(() => {
    if (settled) return
    const left = letters < asked.text.length
    const wait = playing ? LETTER_MS.alone : LETTER_MS.asked
    const timer = setTimeout(
      () => {
        if (left) setLetters(letters + 1)
        else setDesk((was) => ({ ...asked, run: was.run + 1 }))
      },
      left ? wait : 380,
    )
    return () => clearTimeout(timer)
  }, [asked, letters, playing, settled])

  useEffect(() => {
    if (!playing || !visible || !settled) return
    const timer = setTimeout(() => {
      ask(prepared((asked.at + 1) % REQUESTS.length), 'typing')
      setAssistant((was) => (was + 1) % ASSISTANTS.length)
    }, TURN_MS)
    return () => clearTimeout(timer)
  }, [playing, visible, settled, asked.at])

  // On a phone the six names do not fit next to each other.
  useEffect(() => {
    const row = chips.current
    const chosen = row?.children[asked.at]
    if (!row || !(chosen instanceof HTMLElement)) return
    row.scrollTo({
      left: chosen.offsetLeft - (row.clientWidth - chosen.offsetWidth) / 2,
      behavior: reducedMotion() ? 'instant' : 'smooth',
    })
  }, [asked.at])

  const takeOver = () => {
    setPlaying(false)
    setLetters(asked.text.length)
  }

  // Somebody has a pane in their hand. A request that is still being typed
  // would take the desk away from under it, so the box goes back to this one.
  const stay = () => {
    setPlaying(false)
    if (settled) return
    turnTo({ at: desk.at, asset: desk.asset, text: desk.text })
    setLetters(desk.text.length)
  }

  const send = () => {
    setPlaying(false)
    const text = typed.trim()
    setTyped('')
    if (!text) {
      track('demo_request_sent', {
        request: REQUESTS[asked.at].id,
        source: 'box',
      })
      return ask(lost ? prepared(asked.at) : { ...asked }, 'at once')
    }
    const match = understand(text)
    track('demo_request_sent', {
      request: match ? REQUESTS[match.at].id : 'none',
      source: 'box',
    })
    if (match) return ask({ ...match, text }, 'at once')
    setAsked({ ...asked, text })
    setLetters(text.length)
    setDesk((was) => ({ ...was, text }))
    setLost(true)
  }

  const key = (event: KeyboardEvent) => {
    if (event.key !== 'Enter' || event.shiftKey) return
    // Enter also accepts a word while typing Japanese, Chinese or Korean.
    if (event.nativeEvent.isComposing) return
    event.preventDefault()
    send()
  }

  const now = REQUESTS[asked.at]
  const shown = REQUESTS[desk.at]
  const brain = ASSISTANTS[assistant]
  const nextBrain = ASSISTANTS[(assistant + 1) % ASSISTANTS.length]

  return (
    <>
      <p className="site-note mb-2 min-[861px]:hidden">
        Try six demo requests. No real orders.
      </p>
      <div className={cx('home-demo', hue(pour.under))}>
        <div className="home-asked" inert={!away}>
          <button
            type="button"
            className={hue(now.hue)}
            data-shown={away ? '' : undefined}
            onClick={() => input.current?.focus()}
          >
            <span>{asked.text.slice(0, letters)}</span>
            <ArrowUpIcon />
            <span className="pds-hidden">Back to the request</span>
          </button>
        </div>
        <form
          ref={box}
          className={cx('pds-ask home-ask', hue(pour.under))}
          onSubmit={(event) => {
            event.preventDefault()
            send()
          }}
        >
          <span
            key={pour.run}
            aria-hidden="true"
            className={cx(
              'home-pour',
              hue(now.hue),
              pour.run > 0 && 'pds-pour-on',
            )}
          />
          <div ref={words} className="home-ask-field">
            <textarea
              ref={input}
              className="pds-ask-text"
              name="ask"
              rows={2}
              aria-label="Try a demo request about a chart, trade or market"
              value={typed}
              onFocus={takeOver}
              onChange={(event) => setTyped(event.target.value)}
              onKeyDown={key}
            />
            {typed === '' && (
              <div className="home-ghost" aria-hidden="true">
                {asked.text.slice(0, letters)}
                <span className="pds-caret" />
              </div>
            )}
          </div>
          <div className="pds-ask-foot">
            <button
              type="button"
              className="pds-ask-pick"
              aria-label={`Assistant: ${brain.name}. Switch to ${nextBrain.name}`}
              onClick={() => {
                takeOver()
                setAssistant((assistant + 1) % ASSISTANTS.length)
              }}
            >
              <img src={brain.logo} alt="" width={32} height={32} />
              {brain.name}
              <PickIcon />
            </button>
            <span className="home-ask-note">
              Try the demo. Choose an example or type a similar request.
            </span>
            <PauseToggle
              playing={playing}
              size="small"
              thing="the requests"
              onChange={(on) => {
                setPlaying(on)
                setLetters(asked.text.length)
              }}
            />
            <RoundButton
              type="submit"
              size="large"
              label="Show demo result"
              className="pds-ask-send"
            >
              <ArrowUpIcon />
            </RoundButton>
          </div>
        </form>

        <div
          ref={chips}
          className="home-chips"
          role="group"
          aria-label="Requests to try"
        >
          {REQUESTS.map((request, at) => (
            <button
              key={request.id}
              type="button"
              className={cx('pds-chip', hue(request.hue))}
              aria-pressed={at === asked.at}
              onClick={() => {
                setPlaying(false)
                ask(prepared(at), 'typing')
                track('demo_request_sent', {
                  request: request.id,
                  source: 'chip',
                })
              }}
            >
              {request.name}
            </button>
          ))}
        </div>

        <div
          key={desk.run}
          className={cx('home-result', desk.run > 0 && 'desk-arrives')}
        >
          <div className="home-answer" aria-live={playing ? 'off' : 'polite'}>
            <p>
              {lost
                ? 'This demo has six examples. Pick one above or open Pairlens to ask your own AI.'
                : shown.reply(desk.asset)}
            </p>
            {!lost && (
              <ul className="desk-steps">
                {shown.did.map((step) => (
                  <li key={step} className="home-did desk-pop">
                    <CheckIcon />
                    {step}
                  </li>
                ))}
              </ul>
            )}
          </div>
          <Desk id={shown.id} asset={desk.asset} onLift={stay} />
        </div>
      </div>
      <p className="home-source">
        Sample prices from Kraken, Polymarket and five futures exchanges,{' '}
        {SNAPSHOT_DATE}. No real orders.
        <span className="home-wide"> Drag the panels to rearrange them.</span>
      </p>
    </>
  )
}
