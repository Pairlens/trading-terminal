// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useId, useState } from 'react'
import type { ComponentProps } from 'react'

type FieldProps = Omit<ComponentProps<'input'>, 'value' | 'onChange'> & {
  label: string
  value: string
  onChange: (value: string) => void
  /** What a right answer looks like, for the placeholder. */
  example?: string
  /** Said under the field once somebody leaves it with something else in it. */
  expected?: { pattern: RegExp; hint: string }
}

export function Field({
  label,
  value,
  onChange,
  example,
  expected,
  ...input
}: FieldProps) {
  const id = useId()
  // Nobody is told off in the middle of typing.
  const [left, setLeft] = useState(false)
  const wrong = left && !!value && !!expected && !expected.pattern.test(value)

  return (
    <div className="aff-field">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        value={value}
        placeholder={example && `Like ${example}`}
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        {...input}
        aria-invalid={wrong}
        aria-describedby={wrong ? `${id}-hint` : undefined}
        onChange={(event) => onChange(event.target.value.trim())}
        onBlur={() => setLeft(true)}
      />
      {wrong && (
        <p id={`${id}-hint`}>
          That does not look right. Expected {expected.hint}.
        </p>
      )}
    </div>
  )
}
