// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The mark of a website. The ones we list come with the terminal, so nothing
 * is asked of a site before somebody opens it. Any other brings its own once
 * its page is open.
 */
import { useState } from 'react'
import { Globe } from 'lucide-react'
import { cn } from '@pairlens/ui'

import type { SiteId } from '@/lib/web-panel/sites'
import { siteAt } from '@/lib/web-panel/address'

export function SiteLogo({
  site,
  className,
}: {
  site: SiteId
  className?: string
}) {
  return (
    <img
      src={`/sites/${site}.webp`}
      alt=""
      draggable={false}
      data-site-logo={site}
      className={cn('shrink-0 rounded-[22%]', className)}
    />
  )
}

export function PageIcon({
  url,
  icon,
  className,
}: {
  url: string
  /** The page's own, as an https address. */
  icon: string
  className?: string
}) {
  const [broken, setBroken] = useState<string | null>(null)
  const site = siteAt(url)
  if (site) return <SiteLogo site={site.id} className={className} />
  if (icon && broken !== icon) {
    return (
      <img
        src={icon}
        alt=""
        draggable={false}
        referrerPolicy="no-referrer"
        onError={() => setBroken(icon)}
        className={cn('shrink-0 rounded-[22%] object-contain', className)}
      />
    )
  }
  return <Globe className={cn('shrink-0 text-quiet', className)} />
}
