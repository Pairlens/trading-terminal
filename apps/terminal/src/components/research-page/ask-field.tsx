// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Where a report begins: name something, or type the whole question.
 *
 * What was typed is looked up as it is typed. Picking a coin, a company or a
 * list turns it into a pill, and what can be asked about it comes up below.
 * There is always a row that takes the words as they are, so a question never
 * has to match anything to be asked.
 */
import {
  ArrowRight,
  ArrowUp,
  Hash,
  Layers,
  MessageCircleQuestion,
  X,
} from 'lucide-react'
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { KeyboardEvent, ReactNode } from 'react'
import type { TFunction } from 'i18next'

import type { AskAbout, AskInstrument } from '@/lib/research/ask'
import { useInstrumentSearch } from '@/hooks/use-instrument-search'
import { usePreferredMarketResolver } from '@/hooks/use-preferred-market'
import { dexChain } from '@/lib/dex/chain-catalog'
import { isWholeQuestion, kindOf } from '@/lib/research/ask'
import { useWatchlistsStore } from '@/stores/watchlists-store'
import { useResearchQuestionStore } from '@/stores/research-question-store'
import {
  followedGroups,
  fromInstrument,
  namedIn,
  onlyOnce,
  onlyPricedIn,
} from '@/components/research-page/find'
import { AboutMark, InstrumentMark } from '@/components/research-page/thing'
import { aboutName } from '@/components/research-page/words'

const MOST_FOUND = 6

type Row = {
  key: string
  icon: ReactNode
  title: string
  note: string
  take: () => void
}

function kindText(t: TFunction, about: AskInstrument): string {
  switch (kindOf({ kind: 'one', ...about })) {
    case 'company':
      return t('researchPage.field.kind.company')
    case 'fund':
      return t('researchPage.field.kind.fund')
    case 'stable':
      return t('researchPage.field.kind.stable')
    case 'metal':
      return t('researchPage.field.kind.metal')
    case 'meme':
      return t('researchPage.field.kind.meme')
    case 'macro':
      return t('researchPage.field.kind.macro')
    case 'token':
    case 'memecoin':
      return t('researchPage.field.kind.token', {
        chain: dexChain(about.ref.market)?.displayName ?? about.ref.market,
      })
    case 'nft':
      return t('researchPage.field.kind.nft')
    case 'event':
      return t('researchPage.field.kind.event')
    default:
      return t('researchPage.field.kind.coin')
  }
}

export function useFollowed() {
  const lists = useWatchlistsStore((state) => state.state)
  const venueFor = usePreferredMarketResolver()
  return useMemo(() => followedGroups(lists, venueFor), [lists, venueFor])
}

/** What to do with words nobody has to match. */
export function useTake() {
  const venueFor = usePreferredMarketResolver()
  const begin = useResearchQuestionStore((state) => state.begin)
  return (typed: string) => {
    const words = typed.trim()
    if (!words) return
    const named = namedIn(words, venueFor)
    if (named) begin({ kind: 'one', ...named }, words)
    else begin({ kind: 'topic', words }, words)
  }
}

export function AskField({
  autoFocus,
  onSend,
}: {
  autoFocus?: boolean
  /** The arrow, with something to ask about chosen already. */
  onSend?: () => void
}) {
  const { t } = useTranslation()
  const listId = useId()
  const input = useRef<HTMLInputElement>(null)
  const ask = useResearchQuestionStore((state) => state.ask)
  const { begin, change, clear, fresh, settled } =
    useResearchQuestionStore.getState()
  useEffect(settled, [settled])
  const about = ask?.about ?? null
  const [typed, setTyped] = useState('')
  const [at, setAt] = useState(0)
  const [shut, setShut] = useState(false)

  const venueFor = usePreferredMarketResolver()
  const groups = useFollowed()
  const take = useTake()
  const words = typed.trim()
  const searching = about ? '' : words
  const { data, isFetching } = useInstrumentSearch(
    isWholeQuestion(searching) ? '' : searching,
  )

  const pick = (next: AskAbout) => {
    begin(next)
    setTyped('')
    setAt(0)
    input.current?.focus()
  }

  const rows = useMemo((): Array<Row> => {
    if (!searching) return []
    const whole: Row = {
      key: 'whole',
      icon: (
        <span className="rs-found-icon">
          <MessageCircleQuestion size={20} strokeWidth={2} />
        </span>
      ),
      title: t('researchPage.field.whole'),
      note: t('researchPage.field.wholeNote'),
      take: () => {
        take(searching)
        setTyped('')
      },
    }
    if (isWholeQuestion(searching)) return [whole]
    const wanted = searching.toLocaleLowerCase()
    return [
      ...onlyOnce(
        // A token can be listed without so much as a name.
        (data ?? [])
          .filter((inst) => !onlyPricedIn(inst, searching))
          .map((inst) => fromInstrument(inst, venueFor))
          .filter(({ name }) => name.trim() !== ''),
        MOST_FOUND,
      ).map((one): Row => ({
        key: `${one.ref.cls}:${one.ref.market}:${one.ref.id}`,
        icon: <InstrumentMark of={one} size={38} />,
        title: one.name,
        note: kindText(t, one),
        take: () => pick({ kind: 'one', ...one }),
      })),
      ...groups
        .filter(({ name }) => name.toLocaleLowerCase().includes(wanted))
        .slice(0, 2)
        .map((group): Row => ({
          key: `group:${group.name}`,
          icon: (
            <span className="rs-found-icon">
              <Layers size={20} strokeWidth={2} />
            </span>
          ),
          title: group.name,
          note: t('researchPage.field.watchlist'),
          take: () => pick(group),
        })),
      {
        key: 'topic',
        icon: (
          <span className="rs-found-icon">
            <Hash size={20} strokeWidth={2} />
          </span>
        ),
        title: t('researchPage.field.topic', { words: searching }),
        note: t('researchPage.field.topicNote'),
        take: () => pick({ kind: 'topic', words: searching }),
      },
      whole,
    ]
  }, [searching, data, groups, venueFor, t])

  const open = rows.length > 0 && !shut
  const marked = Math.min(at, rows.length - 1)

  const send = () => {
    if (!about) {
      rows.at(marked)?.take()
      return
    }
    // The words belong to the question as soon as they are sent.
    if (words) {
      change({ question: 'own', words, parts: undefined })
      setTyped('')
    } else onSend?.()
  }

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return
    if (event.key === 'Enter') {
      event.preventDefault()
      send()
    } else if (event.key === 'Escape' && open) {
      event.preventDefault()
      setShut(true)
    } else if (event.key === 'Backspace' && !typed && about) {
      event.preventDefault()
      clear()
    } else if (open && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      event.preventDefault()
      const step = event.key === 'ArrowDown' ? 1 : -1
      setAt((marked + step + rows.length) % rows.length)
    }
  }

  return (
    <div className="rs-ask">
      <div className="rs-inq">
        {about ? (
          <button
            type="button"
            className="rs-pill"
            aria-label={`${aboutName(about)}. ${t('researchPage.field.clear')}`}
            title={t('researchPage.field.clear')}
            onClick={() => {
              clear()
              input.current?.focus()
            }}
          >
            <AboutMark about={about} size={34} />
            <b>{aboutName(about)}</b>
            <X size={17} strokeWidth={2.2} aria-hidden />
          </button>
        ) : null}
        <input
          ref={input}
          autoFocus={autoFocus || fresh}
          value={typed}
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-activedescendant={open ? `${listId}-${marked}` : undefined}
          aria-label={t('researchPage.field.title')}
          autoComplete="off"
          spellCheck={false}
          placeholder={
            about
              ? t('researchPage.field.rest')
              : t('researchPage.field.placeholder')
          }
          onChange={(event) => {
            setTyped(event.target.value)
            setAt(0)
            setShut(false)
          }}
          onKeyDown={onKeyDown}
          onBlur={() => setShut(true)}
          onFocus={() => setShut(false)}
        />
        <button
          type="button"
          className="rs-send"
          disabled={about ? !words && !onSend : !words}
          aria-label={t('researchPage.field.go')}
          onClick={send}
        >
          <ArrowUp size={26} strokeWidth={2.4} aria-hidden />
        </button>
      </div>

      {open ? (
        <div
          id={listId}
          role="listbox"
          className="rs-found"
          aria-label={t('researchPage.field.title')}
          aria-busy={isFetching}
          // A press must not take the focus, or the list is gone before it ends.
          onMouseDown={(event) => event.preventDefault()}
        >
          {rows.map((row, i) => (
            <div
              key={row.key}
              id={`${listId}-${i}`}
              role="option"
              tabIndex={-1}
              aria-selected={i === marked}
              className="rs-found-row"
              onMouseMove={() => setAt(i)}
              onClick={row.take}
            >
              {row.icon}
              <span className="min-w-0">
                <b>{row.title}</b>
                <small>{row.note}</small>
              </span>
              <ArrowRight size={20} strokeWidth={2.2} aria-hidden />
            </div>
          ))}
        </div>
      ) : null}
    </div>
  )
}
