// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** What it may read: the whole web, official sources, a few sites, or none. */
import { Menu } from '@base-ui/react/menu'
import { Check } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'

import type { AskWhere, ResearchAsk } from '@/lib/research/ask'

const WHERES: ReadonlyArray<AskWhere> = [
  'everywhere',
  'official',
  'sites',
  'terminal',
]

export function whereText(
  t: TFunction,
  { where, sites = [] }: Pick<ResearchAsk, 'where' | 'sites'>,
): string {
  return where !== 'sites'
    ? t(`researchPage.where.${where}`)
    : sites.length > 0
      ? t('researchPage.where.sites', { sites: sites.join(', ') })
      : t('researchPage.where.sitesPick')
}

/** `reuters.com, https://www.sec.gov/edgar` as two hosts. */
export function readSites(typed: string): Array<string> {
  const hosts = typed.split(/[\s,;]+/).flatMap((word) => {
    const host = word
      .toLowerCase()
      .replace(/^[a-z]+:\/\//, '')
      .replace(/^www\./, '')
      .replace(/[/?#].*$/, '')
    return /^[^.\s]+(\.[^.\s]+)+$/.test(host) ? [host] : []
  })
  return [...new Set(hosts)].slice(0, 8)
}

export function WhereWord({
  ask,
  onPick,
}: {
  ask: ResearchAsk
  onPick: (where: AskWhere) => void
}) {
  const { t } = useTranslation()
  const label = t('researchPage.ask.whereLabel')
  return (
    <Menu.Root modal={false}>
      <Menu.Trigger
        className="rs-word"
        aria-label={`${label}: ${whereText(t, ask)}`}
      >
        <span>{whereText(t, ask)}</span>
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner
          side="bottom"
          align="start"
          sideOffset={6}
          collisionPadding={12}
          className="isolate z-50 outline-hidden"
        >
          <Menu.Popup className="rs-hang rs-menu">
            <Menu.RadioGroup
              value={ask.where}
              onValueChange={(next: AskWhere) => onPick(next)}
              aria-label={label}
            >
              {WHERES.map((where) => (
                <Menu.RadioItem
                  key={where}
                  value={where}
                  closeOnClick
                  className="rs-menu-row"
                >
                  <Check size={18} strokeWidth={2.8} aria-hidden />
                  <span>
                    <b className="first-letter:uppercase">
                      {where === 'sites'
                        ? t('researchPage.where.sitesPick')
                        : t(`researchPage.where.${where}`)}
                    </b>
                    <small>{t(`researchPage.where.${where}Note`)}</small>
                  </span>
                </Menu.RadioItem>
              ))}
            </Menu.RadioGroup>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  )
}
