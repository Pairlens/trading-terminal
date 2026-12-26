// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// "Is mine in there?": a search over every bundled plugin. While somebody
// types, the answers take the place of the shelf, which comes in as `children`.
import { CloseIcon, LogoTile, RoundButton } from '@pairlens/design-system'
import { cx, ground, type } from '@pairlens/design-system/classes'
import { useEffect, useRef, useState } from 'react'
import { findPlugins, linkTo, slugOf } from './catalog'
import type { ReactNode } from 'react'
import { track } from '@/scripts/analytics-events'

export default function PluginFinder({ children }: { children?: ReactNode }) {
  const input = useRef<HTMLInputElement>(null)
  const [typed, setTyped] = useState('')
  const looking = typed.trim() !== ''
  const found = looking ? findPlugins(typed) : []
  const nothing = looking && found.length === 0

  // Back from a plugin, the search is as they left it. The words stay out of
  // the address, so they are never part of a page view.
  useEffect(() => {
    const { searched } = (history.state ?? {}) as { searched?: string }
    if (searched) setTyped(searched)
  }, [])
  const search = (words: string) => {
    setTyped(words)
    history.replaceState({ ...history.state, searched: words }, '')
  }

  // Once they stop typing, whether the search ended well. Never the words.
  useEffect(() => {
    if (!looking) return
    const timer = setTimeout(
      () => track('plugin_searched', { found: !nothing }),
      1200,
    )
    return () => clearTimeout(timer)
  }, [typed, looking, nothing])

  return (
    <>
      <form
        role="search"
        className="plug-find"
        onSubmit={(event) => event.preventDefault()}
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
          aria-label="Find a plugin"
          placeholder="Type a name"
          autoComplete="off"
          spellCheck={false}
          value={typed}
          onChange={(event) => search(event.target.value)}
        />
        {looking && (
          <RoundButton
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
        {looking &&
          `${found.length} ${found.length === 1 ? 'plugin' : 'plugins'} found`}
      </p>
      {found.length > 0 && (
        <ul className="plug-found">
          {found.map(({ plugin, on, note }) => (
            <li key={plugin.id}>
              <a className={ground(on)} {...linkTo(plugin)}>
                <LogoTile
                  src={plugin.logo}
                  alt=""
                  size={72}
                  data-travels={slugOf(plugin.id)}
                />
                <span>
                  <b>{plugin.name}</b>
                  {note}
                </span>
              </a>
            </li>
          ))}
        </ul>
      )}
      {nothing && (
        <div className={cx('plug-none', ground('iris'))}>
          <p>Not yet.</p>
          <p>
            No plugin goes by that name today.{' '}
            <a className={type.link} href="#make">
              You could make it.
            </a>
          </p>
        </div>
      )}
      <div hidden={looking}>{children}</div>
    </>
  )
}
