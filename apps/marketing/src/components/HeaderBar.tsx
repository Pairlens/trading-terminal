// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { Button, SiteHeader } from '@pairlens/design-system'
import type { SiteHeaderProps } from '@pairlens/design-system'
import wordmark from '@/assets/wordmark.webp'
import { SITE } from '@/lib/site'

/** The design system's top bar with our wordmark and our one button. Pages use
 * `SiteHeader.astro`, which knows the links and the star count. */
export function HeaderBar({
  launch,
  ...rest
}: Pick<SiteHeaderProps, 'links' | 'github'> & { launch: boolean }) {
  return (
    <SiteHeader
      logo={
        <img
          src={wordmark.src}
          alt=""
          width={wordmark.width}
          height={wordmark.height}
          decoding="async"
        />
      }
      {...rest}
    >
      <Button
        href={SITE.launchUrl}
        size="small"
        className={launch ? undefined : 'site-launch-back'}
        data-launch-terminal="header"
      >
        Launch in browser
      </Button>
    </SiteHeader>
  )
}
