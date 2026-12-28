// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { Logo, SiteHeader } from '@pairlens/design-system'
import type { HeaderGroup, HeaderLink } from '@pairlens/design-system'
import { HEADER_PICTURES } from '@/components/HeaderPictures'
import { LaunchButton } from '@/components/LaunchButton'

/** The design system's top bar with our logo, our pictures and our one button.
 * Pages use `SiteHeader.astro`, which knows the links and the star count. */
export function HeaderBar({
  links,
  github,
  launch,
}: {
  links: ReadonlyArray<HeaderLink | HeaderGroup>
  github: { href: string; stars?: number }
  launch: boolean
}) {
  return (
    <SiteHeader
      logo={<Logo open />}
      links={links.map((link) =>
        'pages' in link
          ? {
              ...link,
              pages: link.pages.map((page) => ({
                ...page,
                picture: HEADER_PICTURES[page.href],
              })),
            }
          : link,
      )}
      github={github}
    >
      <LaunchButton
        surface="header"
        size="small"
        className={launch ? undefined : 'site-launch-back'}
      />
    </SiteHeader>
  )
}
