// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useTranslation } from 'react-i18next'

import { Input } from '@pairlens/ui/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@pairlens/ui/components/ui/select'
import { Switch } from '@pairlens/ui/components/ui/switch'
import type { PluginConfigField } from '@pairlens/plugin-system'
import { FIELD, SecretInput } from '@/components/chrome/secret-input'
import { useLocalized } from '@/lib/plugin-text'

export function ConfigFieldInput({
  fieldKey,
  field,
  value,
  disabled,
  onChange,
}: {
  fieldKey: string
  field: PluginConfigField
  value: unknown
  disabled: boolean
  onChange: (value: unknown) => void
}) {
  const { t } = useTranslation()
  const { localizedText } = useLocalized()
  const id = `plugin-config-${fieldKey}`
  // A plugin's own field label, in whatever languages its author wrote.
  const label = localizedText(field.label) ?? fieldKey

  const name = (
    <label
      htmlFor={id}
      className="mb-1.5 block text-[13px] font-medium text-muted-foreground"
    >
      {label}
      {field.required ? <span aria-hidden> *</span> : null}
    </label>
  )

  if (field.type === 'boolean') {
    return (
      <div className="flex min-h-11 items-center justify-between gap-4">
        <label htmlFor={id} className="text-[15px] font-medium">
          {label}
        </label>
        <Switch
          id={id}
          checked={Boolean(value)}
          disabled={disabled}
          onCheckedChange={onChange}
        />
      </div>
    )
  }

  if (field.type === 'select' && field.options) {
    return (
      <div>
        {name}
        <Select
          items={field.options.map((option) => ({
            value: option,
            label: option,
          }))}
          value={String(value ?? '')}
          onValueChange={onChange}
          disabled={disabled}
        >
          <SelectTrigger
            id={id}
            className="w-full rounded-xl px-3.5 text-[15px] data-[size=default]:h-11"
          >
            <SelectValue
              placeholder={t('configField.selectLabel', {
                label: label.toLowerCase(),
              })}
            />
          </SelectTrigger>
          <SelectContent>
            {field.options.map((option) => (
              <SelectItem key={option} value={option}>
                {option}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    )
  }

  if (field.type === 'secret') {
    return (
      <div>
        {name}
        <SecretInput
          id={id}
          disabled={disabled}
          aria-required={field.required}
          value={String(value ?? '')}
          onChange={(event) => onChange(event.target.value)}
        />
      </div>
    )
  }

  return (
    <div>
      {name}
      <Input
        id={id}
        type={field.type === 'number' ? 'number' : 'text'}
        autoComplete="off"
        disabled={disabled}
        value={String(value ?? '')}
        className={FIELD}
        onChange={(event) =>
          onChange(
            field.type === 'number'
              ? Number(event.target.value)
              : event.target.value,
          )
        }
      />
    </div>
  )
}
