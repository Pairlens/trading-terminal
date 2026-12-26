// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useState } from 'react'

import { cx, hue as hueClass } from '../classes.ts'
import { RoundButton } from './actions.tsx'
import { ArrowUpIcon } from './icons.tsx'
import { hueVar, vars } from './style.ts'
import type { Hue } from '../classes.ts'
import type { KeyboardEvent, ReactNode } from 'react'

export interface AskBoxProps {
  /** Names the field for screen readers: "Ask your AI". */
  label: string
  value: string
  onValueChange: (value: string) => void
  onSend: (value: string) => void
  /** Names the send button. */
  sendLabel: string
  /** An example request. */
  placeholder?: string
  /** Each request may bring its own colour. When it changes, the new one pours
   * out of the send button over the old one. */
  hue?: Hue
  /** Left of the send button: the model picker, a short note. */
  children?: ReactNode
  disabled?: boolean
  className?: string
}

/** The assistant as one sentence you can type into. Enter sends, Shift and
 * Enter starts a new line. */
export function AskBox({
  label,
  value,
  onValueChange,
  onSend,
  sendLabel,
  placeholder,
  hue = 'iris',
  children,
  disabled = false,
  className,
}: AskBoxProps) {
  // `under` stays painted while `over` pours on top of it. `run` restarts the
  // animation, because a CSS animation only starts with a new element.
  const [pour, setPour] = useState({ under: hue, over: hue, run: 0 })
  if (pour.over !== hue) {
    setPour({ under: pour.over, over: hue, run: pour.run + 1 })
  }

  const ready = !disabled && value.trim() !== ''
  const send = () => {
    if (ready) onSend(value.trim())
  }
  const key = (event: KeyboardEvent) => {
    if (event.key !== 'Enter' || event.shiftKey) return
    // Enter also accepts a word while typing Japanese, Chinese or Korean.
    if (event.nativeEvent.isComposing) return
    event.preventDefault()
    send()
  }

  return (
    <form
      className={cx('pds-ask', hueClass(pour.under), className)}
      onSubmit={(event) => {
        event.preventDefault()
        send()
      }}
    >
      <span
        key={pour.run}
        aria-hidden="true"
        className={cx('pds-pour', pour.run > 0 && 'pds-pour-on')}
        style={vars({ '--pour': hueVar(pour.over) })}
      />
      <textarea
        className="pds-ask-text"
        aria-label={label}
        rows={2}
        value={value}
        placeholder={placeholder}
        disabled={disabled}
        onChange={(event) => onValueChange(event.target.value)}
        onKeyDown={key}
      />
      <div className="pds-ask-foot">
        {children}
        <RoundButton
          type="submit"
          label={sendLabel}
          size="large"
          className="pds-ask-send"
          disabled={!ready}
        >
          <ArrowUpIcon />
        </RoundButton>
      </div>
    </form>
  )
}
