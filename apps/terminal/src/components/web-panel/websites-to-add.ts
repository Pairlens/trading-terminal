// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Websites as things to add to a board. "X next to DOGE" is what somebody has
 * in mind, not "a Web panel, and then X in it", so each site is offered like a
 * panel of its own. What lands on the board is the Web panel, already there.
 */
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import { useBoardPair, useSubject } from './use-subject'
import type { PanePickerEntry } from '@/lib/layout/pane-picker'
import type { SiteId } from '@/lib/web-panel/sites'
import { isStandalone } from '@/lib/platform'
import { SITE_HINTS, sitesFor } from '@/lib/web-panel/sites'
import { hostOf, typedAddress } from '@/lib/web-panel/address'
import { subjectLabel } from '@/lib/web-panel/subject'

/** A question or a long name is not a word to put in a heading. */
const LONGEST_NAME = 14

export type WebsiteEntry = PanePickerEntry & {
  /** One of the sites we know, with its logo. */
  site: SiteId
}

export type Websites = {
  /** What they would stand next to, when it has a short name. */
  name: string | null
  sites: Array<WebsiteEntry>
  /** An address somebody typed into the search. */
  typed: PanePickerEntry | null
}

/** Nothing in a browser: a website cannot open inside one. */
export function useWebsitesToAdd(
  web: PanePickerEntry | undefined,
  asked: string,
): Websites | null {
  const { t } = useTranslation()
  const subject = useSubject(useBoardPair())

  const sites = useMemo(
    () =>
      web
        ? sitesFor(subject).map((site) => ({
            ...web,
            label: site.name,
            description: t(SITE_HINTS[site.id]),
            alias: site.hosts.join(' '),
            site: site.id,
            overrides: { site: site.id },
          }))
        : [],
    [web, subject, t],
  )
  if (!web || (!isStandalone && !localStorage.__sites)) return null

  const url = typedAddress(asked)
  const name = subject ? subjectLabel(subject) : ''
  return {
    name: name !== '' && name.length <= LONGEST_NAME ? name : null,
    sites,
    typed: url
      ? { ...web, label: hostOf(url), description: url, overrides: { url } }
      : null,
  }
}
