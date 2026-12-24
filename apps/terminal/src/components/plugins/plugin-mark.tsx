// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useState } from 'react'
import { useTheme } from 'next-themes'
import {
  Cloud,
  Dog,
  Flame,
  Gem,
  Laptop,
  Layers,
  Rss,
  SquareFunction,
  TrendingUp,
  Users,
  Vote,
} from 'lucide-react'
import { Logo } from '@pairlens/design-system/logo'
import { cn } from '@pairlens/ui'

import { MARK_GROUNDS, pluginBrand, pluginIconSrc } from './plugin-brand'
import type { LucideIcon } from 'lucide-react'
import type { CSSProperties } from 'react'

export type ThemePreviewColors = { light: Array<string>; dark: Array<string> }

/**
 * The plugins that Pairlens makes have no logo of their own to show. They used
 * to wear the app icon, all eleven of them, so a list of them was one picture
 * eleven times. Each gets an icon on the colour of what it brings.
 */
const HOUSE_MARKS: Record<string, { icon: LucideIcon; fill: string }> = {
  'pairlens-intelligence': { icon: Cloud, fill: 'bg-field-cyan text-ink' },
  'pairlens-community': { icon: Users, fill: 'bg-cream text-ink' },
  'user-indicators': { icon: SquareFunction, fill: 'bg-field-gold text-ink' },
  'pairlens-cex-futures': { icon: Layers, fill: 'bg-asset-perp text-ink' },
  'pairlens-dex': { icon: Flame, fill: 'bg-asset-dex text-ink' },
  'pairlens-memecoins': { icon: Dog, fill: 'bg-asset-memecoin text-ink' },
  'memecoin-data-provider': { icon: Rss, fill: 'bg-asset-memecoin text-ink' },
  'pairlens-equities': { icon: TrendingUp, fill: 'bg-asset-stocks text-ink' },
  'pairlens-predictions': { icon: Vote, fill: 'bg-asset-prediction text-ink' },
  'pairlens-nfts': {
    icon: Gem,
    fill: 'bg-asset-nft text-asset-nft-foreground',
  },
  'local-inference': { icon: Laptop, fill: 'bg-field-iris text-ink' },
}

/** The ids that wear one of the marks above, for the test that counts them. */
export const HOUSE_MARK_IDS: ReadonlyArray<string> = [
  'pairlens-core',
  ...Object.keys(HOUSE_MARKS),
]

/**
 * What a plugin looks like, at any size.
 *
 * A logo fills its tile. The ones drawn as a circle or as a bare shape get the
 * ground they need for that (`MARK_GROUNDS`), so a row of venues reads as a row
 * and not as four kinds of sticker. Then, in order: the icon of a plugin of
 * ours, the palette of a theme, and two letters on a colour for anything else.
 */
export function PluginMark({
  id,
  name,
  icon,
  themeColors,
  size,
  className,
}: {
  id: string
  /** For a screen reader. Leave it empty next to the written name. */
  name?: string
  /** The image the manifest names; a bundled plugin brings its own. */
  icon?: string
  themeColors?: ThemePreviewColors
  /** Edge in px. Leave it out to size the mark with classes. */
  size?: number
  className?: string
}) {
  const [failed, setFailed] = useState(false)
  const { resolvedTheme } = useTheme()
  const box =
    'inline-flex shrink-0 items-center justify-center overflow-hidden rounded-[27%]'
  const edge: CSSProperties | undefined = size
    ? { width: size, height: size }
    : undefined
  // The id is there for the mark to be found when it has somewhere to jump to.
  const spoken = {
    'data-plugin-mark': id,
    ...(name ? { role: 'img', 'aria-label': name } : { 'aria-hidden': true }),
  }

  if (id === 'pairlens-core') {
    return (
      <span
        {...spoken}
        className={cn(box, 'bg-ink text-cream dark:bg-raised', className)}
        style={edge}
      >
        <Logo glasses peek="rest" className="pointer-events-none w-[76%]" />
      </span>
    )
  }

  const house = Object.hasOwn(HOUSE_MARKS, id) ? HOUSE_MARKS[id] : undefined
  if (house) {
    const Icon = house.icon
    return (
      <span {...spoken} className={cn(box, house.fill, className)} style={edge}>
        <Icon className="size-[56%]" strokeWidth={2} aria-hidden />
      </span>
    )
  }

  const src = pluginIconSrc(id, icon)
  if (src && !failed) {
    const ground = MARK_GROUNDS[src]
    return (
      <span
        data-plugin-mark={id}
        className={cn(box, !ground && 'bg-white', className)}
        style={{ ...edge, background: ground?.fill }}
      >
        <img
          src={src}
          alt={name ?? ''}
          draggable={false}
          className={cn(
            'object-contain',
            ground?.bare ? 'size-[66%]' : 'size-full',
          )}
          onError={() => setFailed(true)}
        />
      </span>
    )
  }

  const palette = themeColors
    ? resolvedTheme === 'light'
      ? themeColors.light
      : themeColors.dark
    : []
  if (palette.length > 0) {
    return (
      <span {...spoken} className={cn(box, className)} style={edge}>
        {palette.slice(0, 5).map((color, i) => (
          <span
            key={i}
            className="h-full flex-1"
            style={{ backgroundColor: color }}
          />
        ))}
      </span>
    )
  }

  const brand = pluginBrand(
    id,
    name ?? id.replace(/^pairlens-/, '').replaceAll('-', ' '),
  )
  return (
    <span
      {...spoken}
      className={cn(box, 'font-display font-semibold', className)}
      style={{
        ...edge,
        background: brand.tint,
        color: brand.fg,
        fontSize: size ? Math.max(11, Math.round(size * 0.32)) : 11,
      }}
    >
      {brand.mono}
    </span>
  )
}
