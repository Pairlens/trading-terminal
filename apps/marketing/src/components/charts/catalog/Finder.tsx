// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// The bar over a page of the catalog: a search over everything on it, and a
// button for every shelf. The page is plain HTML, and this only hides what does
// not match, so there is nothing to wait for.
import { CloseIcon, RoundButton } from '@pairlens/design-system'
import { chip } from '@pairlens/design-system/classes'
import { useEffect, useRef, useState } from 'react'
import { isSmall } from '../LiveChart'
import { finds, plain } from './find'
import type { Field } from '@pairlens/design-system/classes'
import type { CatalogName } from './pages'
import { track } from '@/scripts/analytics-events'

interface Entry {
  item: HTMLElement
  shelf: HTMLElement | null
  text: string
}

/** Everything that can be found on the page. The words of a card are on it. */
const entriesOf = (): Array<Entry> =>
  Array.from(document.querySelectorAll<HTMLElement>('[data-item]'), (item) => {
    const shelf = item.closest<HTMLElement>('[data-shelf]')
    const words = [item.dataset.item, item.dataset.words, shelf?.dataset.shelf]
    return {
      item,
      shelf,
      text: plain(`${words.join(' ')} ${item.textContent}`),
    }
  })

export interface FinderProps {
  catalog: CatalogName
  /** "indicator": what somebody looks for here. */
  one: string
  shelves: ReadonlyArray<{ id: string; name: string; on: Field }>
}

export default function Finder({ catalog, one, shelves }: FinderProps) {
  const bar = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const [typed, setTyped] = useState('')
  const [count, setCount] = useState<number | null>(null)
  const [here, setHere] = useState<string>()
  /** The field of a phone has no room for all of it. */
  const [narrow, setNarrow] = useState(false)
  useEffect(() => setNarrow(isSmall()), [])
  const looking = typed.trim() !== ''
  const wish = `Find ${/^[aeiou]/.test(one) ? 'an' : 'a'} ${one}`

  // The answers stand where the first shelf was.
  const search = (words: string) => {
    setTyped(words)
    const strip = bar.current
    const main = strip?.closest('main')
    if (!strip || !main) return
    const wanted = words.trim()
    const kept = new Set<HTMLElement | null>()
    let found = 0
    for (const { item, shelf, text } of entriesOf()) {
      const fits = !wanted || finds(wanted, text)
      item.hidden = !fits
      if (!fits) continue
      found += 1
      kept.add(shelf)
    }
    for (const shelf of main.querySelectorAll<HTMLElement>('[data-shelf]'))
      shelf.hidden = !kept.has(shelf)
    main.toggleAttribute('data-looking', wanted !== '')
    main.toggleAttribute('data-nothing', wanted !== '' && found === 0)
    setCount(wanted ? found : null)
    const top = strip.parentElement!.offsetTop
    if (wanted && scrollY > top) scrollTo({ top, behavior: 'instant' })
  }

  useEffect(() => {
    if (!looking) return
    const timer = setTimeout(
      () => track('catalog_searched', { catalog, found: count !== 0 }),
      1200,
    )
    return () => clearTimeout(timer)
  }, [catalog, typed, looking, count])

  // The shelf in the middle of the screen is the one you are at.
  useEffect(() => {
    const seen = new IntersectionObserver(
      (entries) => {
        for (const { isIntersecting, target } of entries)
          if (isIntersecting) setHere(target.id)
          else setHere((now) => (now === target.id ? undefined : now))
      },
      { rootMargin: '-45% 0px -54%' },
    )
    for (const { id } of shelves) {
      const shelf = document.getElementById(id)
      if (shelf) seen.observe(shelf)
    }
    return () => seen.disconnect()
  }, [shelves])

  // On a phone the buttons are a row that is wider than the screen.
  useEffect(() => {
    const row = bar.current?.querySelector('nav')
    const now = row?.querySelector<HTMLElement>('[aria-current]')
    if (!row || !now) return
    const left = now.offsetLeft - (row.clientWidth - now.offsetWidth) / 2
    row.scrollTo({ left, behavior: 'smooth' })
  }, [here])

  return (
    <div ref={bar} className="catalog-finder">
      <form
        role="search"
        onSubmit={(event) => {
          event.preventDefault()
          input.current?.blur()
        }}
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 28 28"
          fill="none"
          stroke="currentColor"
          strokeWidth={3.4}
        >
          <circle cx="12" cy="12" r="8.6" />
          <path d="M18.4 18.4 26 26" />
        </svg>
        <input
          ref={input}
          type="search"
          enterKeyHint="search"
          aria-label={wish}
          placeholder={narrow ? 'Find one' : wish}
          autoComplete="off"
          spellCheck={false}
          value={typed}
          onChange={(event) => search(event.target.value)}
        />
        {looking && (
          <RoundButton
            size="small"
            label="Clear the search"
            onClick={() => {
              search('')
              input.current?.focus()
            }}
          >
            <CloseIcon />
          </RoundButton>
        )}
      </form>
      <p className="pds-hidden" aria-live="polite">
        {count !== null && `${count} found`}
      </p>
      <nav aria-label="On this page">
        {shelves.map(({ id, name, on }) => (
          <a
            key={id}
            href={`#${id}`}
            className={chip({ hue: on })}
            aria-current={here === id && !looking ? 'location' : undefined}
            onClick={() => looking && search('')}
          >
            {name}
          </a>
        ))}
      </nav>
    </div>
  )
}
