// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useEffect, useRef, useState } from 'react'
import { searchPages } from './search'
import type { KeyboardEvent } from 'react'
import type { SearchPage } from './search'
import { track } from '@/scripts/analytics-events'

/** Opens under the box while you type. The arrows walk through the results,
 * Enter opens the first one, Escape closes. */
export default function DocsSearch({ total }: { total: number }) {
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [pages, setPages] = useState<Array<SearchPage>>([])
  const form = useRef<HTMLFormElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const asked = useRef(false)

  const load = async () => {
    if (asked.current) return
    asked.current = true
    try {
      const answer = await fetch('/docs/search.json')
      setPages(await answer.json())
    } catch {
      // Offline for a moment. The next focus tries again.
      asked.current = false
    }
  }

  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey)) return
      if (event.key.toLowerCase() !== 'k') return
      event.preventDefault()
      track('docs_search_opened', { trigger: 'hotkey' })
      setOpen(true)
      input.current?.focus()
      input.current?.select()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])

  useEffect(() => {
    if (!open) return
    const leave = ({ target }: Event) => {
      if (!form.current?.contains(target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', leave)
    document.addEventListener('focusin', leave)
    return () => {
      document.removeEventListener('pointerdown', leave)
      document.removeEventListener('focusin', leave)
    }
  }, [open])

  const links = () => [
    ...(form.current?.querySelectorAll<HTMLAnchorElement>('.docs-hit') ?? []),
  ]

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      setOpen(false)
      input.current?.focus()
      return
    }
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key]
    if (!step) return
    event.preventDefault()
    const stops = [input.current, ...links()]
    const now = stops.findIndex((stop) => stop === document.activeElement)
    stops[Math.min(Math.max(now + step, 0), stops.length - 1)]?.focus()
  }

  const typed = query.trim() !== ''
  const { summary, hits } = searchPages(pages, query)

  return (
    <form
      ref={form}
      className="docs-search"
      role="search"
      onSubmit={(event) => {
        event.preventDefault()
        links()[0]?.click()
      }}
      onKeyDown={onKeyDown}
    >
      <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24">
        <path
          d="M10.5 3.5a7 7 0 1 1 0 14 7 7 0 0 1 0-14Zm5 12 5 5"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
      </svg>
      <input
        ref={input}
        type="search"
        autoComplete="off"
        spellCheck={false}
        aria-label="Search the docs"
        aria-keyshortcuts="Meta+K Control+K"
        placeholder={`Search ${total} pages`}
        value={query}
        onFocus={load}
        onPointerDown={() => {
          setOpen(true)
          if (document.activeElement !== input.current)
            track('docs_search_opened', { trigger: 'field' })
        }}
        onChange={(event) => {
          setQuery(event.target.value)
          setOpen(true)
        }}
      />
      {typed && open && pages.length > 0 && (
        <div className="docs-hits">
          <p aria-live="polite">{summary}</p>
          {hits.map(({ id, title, description }) => (
            <a
              key={id}
              className="docs-hit"
              href={`/docs/${id}`}
              onClick={() => track('docs_search_selected', { target: id })}
            >
              <strong>{title}</strong>
              <span>{description}</span>
            </a>
          ))}
        </div>
      )}
    </form>
  )
}
