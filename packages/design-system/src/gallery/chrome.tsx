// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'

import type { ThemeDefinition } from '@pairlens/plugins/themes'

/** The languages the terminal ships in. Seven of them have no Space Grotesk. */
export const LANGUAGES = {
  en: ['How much will I lose?', 'Only what you set.'],
  de: ['Wie viel kann ich verlieren?', 'Nur was du festlegst.'],
  ru: ['Сколько я могу потерять?', 'Только то, что вы задали.'],
  uk: ['Скільки я можу втратити?', 'Лише те, що ви задали.'],
  th: ['ฉันจะเสียได้เท่าไร', 'เท่าที่คุณตั้งไว้เท่านั้น'],
  zh: ['我最多会亏多少？', '只亏你设定的。'],
  ja: ['いくらまで負ける？', '決めた分だけ。'],
  ko: ['얼마나 잃을 수 있나요?', '정한 만큼만.'],
} as const
export type Language = keyof typeof LANGUAGES

/** Reads and writes one choice in the address, so a view can be linked to and a
 * script can open it. */
export function useChoice<T extends string>(
  key: string,
  fallback: T,
): [T, (next: T) => void] {
  const [value, setValue] = useState<T>(
    () =>
      (new URLSearchParams(location.search).get(key) as T | null) ?? fallback,
  )
  return [
    value,
    (next) => {
      const url = new URL(location.href)
      url.searchParams.set(key, next)
      history.replaceState(null, '', url)
      setValue(next)
    },
  ]
}

export function Picker<T extends string>(props: {
  label: string
  value: T
  options: ReadonlyArray<T>
  onChange: (value: T) => void
}) {
  return (
    <label>
      {props.label}
      <select
        value={props.value}
        onChange={(event) => props.onChange(event.target.value as T)}
      >
        {props.options.map((option) => (
          <option key={option}>{option}</option>
        ))}
      </select>
    </label>
  )
}

export function useMode() {
  const [mode, setMode] = useChoice<'dark' | 'light'>('mode', 'dark')
  useEffect(() => {
    document.documentElement.classList.toggle('dark', mode === 'dark')
  }, [mode])
  return (
    <Picker
      label="Mode"
      value={mode}
      options={['dark', 'light']}
      onChange={setMode}
    />
  )
}

/** The same two rules lib/theme/apply-theme.ts writes in the terminal. */
export function useTheme(theme: ThemeDefinition | null) {
  useEffect(() => {
    if (!theme) return
    const rule = (selector: string, vars: Record<string, string>) =>
      `${selector}{${Object.entries(vars)
        .map(([name, value]) => `${name}:${value}`)
        .join(';')}}`
    const tag = document.createElement('style')
    tag.textContent = rule(':root', theme.light) + rule('.dark', theme.dark)
    document.head.append(tag)
    return () => tag.remove()
  }, [theme])
}

export function Bar({ children }: { children: ReactNode }) {
  return <div className="g-bar">{children}</div>
}
