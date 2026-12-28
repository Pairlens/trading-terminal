// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
//
// The outline of a phone's first screen as HTML, with the English words in it.
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

import { BootOutlines } from '../src/mobile/boot/boot-outline'
import english from '../src/locales/en/translation.json'

const word = (key: string): string => {
  const found = key
    .split('.')
    .reduce<unknown>(
      (at, part) => (at as Record<string, unknown> | undefined)?.[part],
      english,
    )
  if (typeof found !== 'string') throw new Error(`[outline] no word at ${key}`)
  return found
}

export const drawOutline = (): string =>
  renderToStaticMarkup(createElement(BootOutlines, { t: word }))
