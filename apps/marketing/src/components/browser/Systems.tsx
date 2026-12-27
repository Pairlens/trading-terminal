// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// The three downloads, one press each. The visitor's own system stands out. A
// phone cannot use the files, so there the same three lead to /install, which
// sends the page to a computer.
import {
  ArrowUpIcon,
  LinuxIcon,
  MacIcon,
  WindowsIcon,
} from '@pairlens/design-system'
import { useEffect, useState } from 'react'
import { SYSTEMS } from '@/components/install/content'
import { visitorOs } from '@/scripts/analytics-events'

const ICONS = { mac: MacIcon, win: WindowsIcon, linux: LinuxIcon }

export default function Systems() {
  const [own, setOwn] = useState<ReturnType<typeof visitorOs>>()
  useEffect(() => setOwn(visitorOs()), [])
  const phone = own === 'mobile'

  return (
    <ul className="browser-systems">
      {SYSTEMS.map(({ id, name, os, href }) => {
        const Icon = ICONS[id]
        return (
          <li key={id}>
            <a
              href={phone ? '/install' : href}
              data-own={own === id || undefined}
              data-os-download={phone ? undefined : 'browser-page'}
              data-os={phone ? undefined : os}
            >
              <Icon />
              <span>
                <span className="pds-hidden">Download for </span>
                {name}
              </span>
              <ArrowUpIcon className="browser-systems-arrow" />
            </a>
          </li>
        )
      })}
    </ul>
  )
}
