// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// ── The composer ─────────────────────────────────────────────────────
//
// One solid pill with the send button inside it. Who answers is chosen at
// the top of the window, so nothing in here competes with the words.
//
// It never locks. A turn can run 28 steps and take minutes, and the field
// used to be disabled for every one of them, so a user who thought of a
// correction halfway through could not even write it down. Now the text
// is always typeable and a message sent mid-run is handed to the host to
// queue; only the send BUTTON changes, into a stop control.

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import { ArrowUp, Square } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import type { FormEvent, KeyboardEvent } from 'react'

/** Composer growth ceiling — past this it scrolls instead of eating the chat. */
const MAX_COMPOSER_HEIGHT = 132

type CopilotInputProps = {
  /** The host decides whether this sends now or queues — see `queued`. */
  onSend: (message: string) => void
  status: string
  onStop: () => void
  /** A message already waiting for the current run to finish. */
  queued?: boolean
  /** Composer placeholder — other hosts (the builder assistant) pass their own. */
  placeholder?: string
  /**
   * Bump to put the cursor in the composer. A counter rather than a boolean so
   * the same request twice still focuses twice (the assistant's "Build with
   * AI" entry points, when the rail is already open).
   */
  focusSignal?: number
  /**
   * Text to drop into the composer for the user to edit before sending,
   * applied whenever `seedSignal` changes. This is the half of
   * `askAssistant` that does NOT send: a "Build with AI" button that
   * opens the chat with the request already typed.
   */
  seedText?: string
  seedSignal?: number
}

export function CopilotInput({
  onSend,
  status,
  onStop,
  queued = false,
  placeholder,
  focusSignal = 0,
  seedText,
  seedSignal = 0,
}: CopilotInputProps) {
  const { t } = useTranslation()
  const [value, setValue] = useState('')
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const userEngagedRef = useRef(false)
  const isReady = status === 'ready'
  const isStreaming = status === 'streaming'

  useEffect(() => {
    if (isReady && userEngagedRef.current) inputRef.current?.focus()
  }, [isReady])

  useEffect(() => {
    if (focusSignal > 0) inputRef.current?.focus()
  }, [focusSignal])

  useEffect(() => {
    if (seedSignal <= 0 || !seedText) return
    setValue(seedText)
    const field = inputRef.current
    if (!field) return
    field.focus()
    // Caret at the end, not selecting the seed: the point is to let the
    // user add to it, and a selection would delete it on the next key.
    field.setSelectionRange(seedText.length, seedText.length)
  }, [seedSignal, seedText])

  // Grow the composer with its content so a long message wraps into a block
  // instead of scrolling away on one endless line. Measured rather than left to
  // `field-sizing: content`, which older WebKit (so older desktop builds) lacks.
  // Measured again when the width changes: the phone draws this field before
  // its tab is on screen, where everything is one letter wide.
  useLayoutEffect(() => {
    const el = inputRef.current
    if (!el) return
    let width = 0
    const fit = () => {
      if (el.clientWidth === 0) return
      width = el.clientWidth
      el.style.height = 'auto'
      // scrollHeight is content + padding; borders sit outside it under
      // border-box, and omitting them would leave the box 2px short of its text.
      const borders = el.offsetHeight - el.clientHeight
      el.style.height = `${Math.min(el.scrollHeight + borders, MAX_COMPOSER_HEIGHT)}px`
    }
    fit()
    const watch = new ResizeObserver(() => {
      if (el.clientWidth !== width) fit()
    })
    watch.observe(el)
    return () => watch.disconnect()
  }, [value])

  const submit = useCallback(() => {
    const trimmed = value.trim()
    // One queued message, not a backlog: the second one would be answered
    // with context the user wrote three minutes and one answer ago.
    if (!trimmed || queued) return
    onSend(trimmed)
    setValue('')
  }, [value, queued, onSend])

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    submit()
  }

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    // Enter sends, Shift+Enter breaks the line. `isComposing` lets an IME
    // (ja/ko/zh) accept its candidate with Enter without firing the message.
    if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return
    e.preventDefault()
    submit()
  }

  return (
    <div className="assistant-ask-field shrink-0">
      <form
        data-move="ask-field"
        onSubmit={handleSubmit}
        // Anywhere on the pill is the field, the way it looks.
        onClick={() => inputRef.current?.focus()}
        className="assistant-field cursor-text"
      >
        <textarea
          ref={inputRef}
          rows={1}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={handleKeyDown}
          onFocus={() => {
            userEngagedRef.current = true
          }}
          placeholder={
            queued
              ? t('copilot.queuedHint')
              : (placeholder ?? t('copilot.placeholder'))
          }
          disabled={queued}
          className="no-scrollbar min-w-0 flex-1 resize-none overflow-y-auto bg-transparent text-[14px] leading-5 outline-none placeholder:opacity-100"
        />
        {isStreaming ? (
          <button
            type="button"
            onClick={onStop}
            aria-label={t('copilot.stop')}
            title={t('copilot.stop')}
            className="assistant-send"
          >
            <Square className="size-3.5 fill-current" />
          </button>
        ) : (
          <button
            type="submit"
            disabled={queued || !value.trim()}
            aria-label={t('copilot.send')}
            title={t('copilot.send')}
            className="assistant-send"
          >
            <ArrowUp className="size-[18px]" strokeWidth={2.25} />
          </button>
        )}
      </form>
    </div>
  )
}
