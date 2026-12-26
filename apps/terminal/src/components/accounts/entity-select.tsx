// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** Which regional company of a venue an account is with (OKX today). */
import { useTranslation } from 'react-i18next'

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@pairlens/ui/components/ui/select'

import type { ComponentProps } from 'react'

/** '' is "match my region". A Select has no empty value, so it goes by this. */
const AUTO = 'auto'

export function EntitySelect({
  options,
  value,
  onChange,
  disabled,
  align,
  brief,
  ...trigger
}: {
  options: ReadonlyArray<{ value: string; label: string }>
  value: string
  onChange: (value: string) => void
  align?: 'start' | 'end'
  /** One word on the button; the open list still says what Auto does. */
  brief?: boolean
} & Omit<ComponentProps<typeof SelectTrigger>, 'value' | 'onChange'>) {
  const { t } = useTranslation()
  const items = options.map((option) => ({
    value: option.value || AUTO,
    label: option.value ? option.label : t('accounts.entityAuto'),
  }))
  return (
    <Select
      items={items}
      value={value || AUTO}
      disabled={disabled}
      onValueChange={(next) => onChange(!next || next === AUTO ? '' : next)}
    >
      <SelectTrigger {...trigger}>
        <SelectValue>
          {brief && !value ? t('accounts.entityAutoShort') : undefined}
        </SelectValue>
      </SelectTrigger>
      <SelectContent align={align}>
        {items.map((item) => (
          <SelectItem key={item.value} value={item.value}>
            {item.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
