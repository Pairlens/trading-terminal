// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { SiteHeader } from '@pairlens/design-system'
import type { SiteHeaderProps } from '@pairlens/design-system'
import wordmark from '@/assets/wordmark.webp'
import { LaunchButton } from '@/components/LaunchButton'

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
      <LaunchButton
        surface="header"
        size="small"
        className={launch ? undefined : 'site-launch-back'}
      />
    </SiteHeader>
  )
}
