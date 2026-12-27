// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The three pages of the tour that set something: the language, the currency
 * and the looks. Every pick counts at once, and the page shows it.
 */
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { TourWords } from './tour-words'
import { inWords } from './story-media'
import type { OnboardingThemesState } from './onboarding-themes'
import type { CSSProperties } from 'react'
import type { ColorMode } from '@/lib/settings/color-mode'
import type { DisplayCurrency } from '@/lib/settings/display-currencies'
import {
  BOOK_WIDTHS,
  CANDLE_PATHS,
} from '@/components/plugins/board-in-miniature'
import { SUPPORTED_LANGUAGES } from '@/lib/settings/languages'
import { DISPLAY_CURRENCIES } from '@/lib/settings/display-currencies'
import { currencyName } from '@/lib/currency-name'
import { prefersReducedMotion } from '@/lib/motion/reduced-motion'
import { byWallOrder, shownThemeId, themeToKeep } from '@/lib/theme/house-theme'

// ── The language ─────────────────────────────────────────────────────

/** Hello, and how wide a letter of it is, in ems. */
const HELLO: Record<string, readonly [word: string, letter: number]> = {
  en: ['Hello', 0.56],
  es: ['Hola', 0.56],
  zh: ['你好', 1.06],
  ru: ['Привет', 0.69],
  fr: ['Bonjour', 0.56],
  pt: ['Olá', 0.56],
  de: ['Hallo', 0.56],
  it: ['Ciao', 0.56],
  ja: ['こんにちは', 1.06],
  ko: ['안녕하세요', 1.02],
  vi: ['Xin chào', 0.56],
  tr: ['Merhaba', 0.6],
  id: ['Halo', 0.56],
  'zh-Hant': ['你好', 1.06],
  th: ['สวัสดี', 0.7],
  uk: ['Привіт', 0.66],
  pl: ['Cześć', 0.56],
}
const EACH_MS = 2300

/** Letters the way a reader counts them, so an accent never moves alone. */
const lettersOf = (word: string, language: string) =>
  [
    ...new Intl.Segmenter(language, { granularity: 'grapheme' }).segment(word),
  ].map((part) => part.segment)

type Greeting = { code: string; turn: number }

/** One word, standing up letter by letter, or sitting down again. */
function Hello({ code, gone }: { code: string; gone?: boolean }) {
  const [word, letter] = HELLO[code] ?? HELLO.en
  const letters = lettersOf(word, code)
  return (
    <span
      className="tour-hello"
      lang={code}
      data-gone={gone ? '' : undefined}
      style={
        {
          '--big': Math.min(
            letter > 0.9 ? 250 : 330,
            Math.round(1330 / (letters.length * letter)),
          ),
          '--small': Math.min(
            letter > 0.9 ? 124 : 166,
            Math.round(372 / (letters.length * letter * 0.95)),
          ),
        } as CSSProperties
      }
    >
      {letters.map((one, i) => (
        <b key={i} style={{ '--i': i } as CSSProperties}>
          {one === ' ' ? '\u00a0' : one}
        </b>
      ))}
    </span>
  )
}

export function LanguagePage({
  value,
  onPick,
}: {
  value: string
  onPick: (code: string) => void
}) {
  const { t } = useTranslation()
  const [picked, setPicked] = useState(false)
  const [[now, before], setWords] = useState<[Greeting, Greeting | null]>([
    { code: HELLO[value] ? value : 'en', turn: 0 },
    null,
  ])

  const say = (code: string) =>
    setWords(([last]) => [{ code, turn: last.turn + 1 }, last])

  // It goes round the languages until somebody recognises theirs.
  useEffect(() => {
    if (picked || prefersReducedMotion()) return
    const timer = setInterval(() => {
      if (document.visibilityState === 'hidden') return
      setWords(([last]) => {
        const at = SUPPORTED_LANGUAGES.findIndex((l) => l.code === last.code)
        const next = SUPPORTED_LANGUAGES[(at + 1) % SUPPORTED_LANGUAGES.length]
        return [{ code: next.code, turn: last.turn + 1 }, last]
      })
    }, EACH_MS)
    return () => clearInterval(timer)
  }, [picked])

  return (
    <>
      <div className="tour-greeting" aria-hidden>
        {before && <Hello key={before.turn} code={before.code} gone />}
        <Hello key={now.turn} code={now.code} />
      </div>
      <TourWords id="language" />
      <div
        className="tour-languages"
        role="radiogroup"
        aria-label={t('onboarding.language.title')}
      >
        {SUPPORTED_LANGUAGES.map(({ code, nativeName }) => (
          <label
            key={code}
            lang={code}
            data-now={!picked && now.code === code ? '' : undefined}
          >
            <input
              type="radio"
              name="tour-language"
              value={code}
              checked={value === code}
              onChange={() => {
                setPicked(true)
                say(code)
                onPick(code)
              }}
              // A press on the language it already speaks is an answer too.
              onClick={() => {
                if (value !== code || picked) return
                setPicked(true)
                say(code)
              }}
            />
            {nativeName}
          </label>
        ))}
      </div>
    </>
  )
}

// ── The currency ─────────────────────────────────────────────────────

/** An example balance, at the rates of 23 December 2026. */
const EXAMPLE = 24180.12
const RATES: Record<DisplayCurrency, number> = {
  USD: 1,
  EUR: 0.93545,
  GBP: 0.78212,
}

export function CurrencyPage({
  value,
  onPick,
}: {
  value: DisplayCurrency
  onPick: (code: DisplayCurrency) => void
}) {
  const { t, i18n } = useTranslation()
  return (
    <>
      <TourWords id="currency" />
      <div
        className="tour-money"
        role="radiogroup"
        aria-label={t('onboarding.currency.title')}
      >
        {DISPLAY_CURRENCIES.map(({ code, label, symbol }) => (
          <label key={code}>
            <input
              type="radio"
              name="tour-currency"
              value={code}
              checked={value === code}
              onChange={() => onPick(code)}
            />
            <b aria-hidden>{symbol}</b>
            <span>
              <small>{currencyName(code, label, i18n.language)}</small>
              <span aria-hidden>
                {symbol}
                {inWords(EXAMPLE * RATES[code], i18n.language)}
              </span>
            </span>
          </label>
        ))}
      </div>
    </>
  )
}

// ── The looks ────────────────────────────────────────────────────────

const MODES: ReadonlyArray<ColorMode> = ['light', 'dark', 'system']

export function ThemePage({
  mode,
  onMode,
  isDark,
  themes,
}: {
  mode: ColorMode
  onMode: (mode: ColorMode) => void
  isDark: boolean
  themes: OnboardingThemesState
}) {
  const { t, i18n } = useTranslation()
  const { activeThemeId, selectTheme } = themes
  const wall = useMemo(
    () => [...themes.themes].sort((a, b) => byWallOrder(a.id, b.id)),
    [themes.themes],
  )
  const shown = shownThemeId(activeThemeId)
  const name = wall.find((theme) => theme.id === shown)?.name ?? 'Pairlens'
  return (
    <>
      <TourWords id="themeStep">
        <div
          className="tour-modes"
          role="radiogroup"
          aria-label={t('onboarding.themeStep.label')}
        >
          {MODES.map((one) => (
            <label key={one}>
              <input
                type="radio"
                name="tour-mode"
                value={one}
                checked={mode === one}
                onChange={() => onMode(one)}
              />
              {t(`onboarding.themeStep.${one}`)}
            </label>
          ))}
        </div>
      </TourWords>
      <div className="tour-look" aria-hidden>
        <div>
          <p>
            {inWords(47399.9, i18n.language)}
            <em>{`+${inWords(5.43, i18n.language)}%`}</em>
          </p>
          <svg viewBox="0 0 520 300" preserveAspectRatio="none">
            <path d={CANDLE_PATHS.up} fill="var(--up-text)" />
            <path d={CANDLE_PATHS.down} fill="var(--down-text)" />
          </svg>
        </div>
        <div>
          <svg viewBox="0 0 100 180" preserveAspectRatio="none">
            {BOOK_WIDTHS.map((width, i) => (
              <rect
                key={i}
                y={i * 10}
                width={width}
                height={6.5}
                rx={2}
                fill={i < 9 ? 'var(--down-text)' : 'var(--up-text)'}
                opacity={0.8}
              />
            ))}
          </svg>
        </div>
        <div>
          <i />
          <i />
          <span>{t('terminal.trade.buyAsset', { asset: 'BTC' })}</span>
        </div>
      </div>
      <div className="tour-palettes">
        <p aria-hidden>{name}</p>
        <div
          role="radiogroup"
          aria-label={t('onboarding.themeStep.paletteTitle')}
        >
          {wall.map((theme) => {
            const colours = theme.definition[isDark ? 'dark' : 'light']
            return (
              <label key={theme.id} title={theme.name}>
                <input
                  type="radio"
                  name="tour-palette"
                  value={theme.id}
                  aria-label={theme.name}
                  checked={shown === theme.id}
                  onChange={() => selectTheme(themeToKeep(theme.id))}
                />
                <i style={{ background: colours?.['--card'] }} />
                <i style={{ background: colours?.['--primary'] }} />
              </label>
            )
          })}
        </div>
      </div>
    </>
  )
}
