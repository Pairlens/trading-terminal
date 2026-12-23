// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useId } from 'react'
import { startBehavior } from '../behaviors.ts'
import { cx } from '../classes.ts'
import {
  BESIDE_NAME,
  DAY_RIM,
  EYES,
  FRAME,
  GLASSES_VIEW_BOX,
  LENS,
  NAME,
  NIGHT_RIM,
  PRICE,
  VIEW_BOX,
} from './logo-shapes.ts'
import { vars } from './style.ts'
import type { InstrumentClass } from '@pairlens/shared/market-ref'

const start = (element: HTMLElement | null) =>
  element ? startBehavior('logo', element) : undefined

export interface LogoProps {
  /** Only the glasses, for a place as narrow as the rail of the terminal. */
  glasses?: boolean
  /** When the shades drop. `near`: as soon as the pointer comes close, for the
   * site. `rest`: only after it stayed on the logo itself for five seconds, for
   * a place where people work around it. */
  peek?: 'near' | 'rest'
  /** The price in the lenses moves all the time. Never next to a live price. */
  open?: boolean
  /** The price takes the colour of what is being traded. */
  asset?: InstrumentClass
  /** What it is called out loud. Leave it out when the link or the heading
   * around it says it already. */
  label?: string
  className?: string
}

/** The price, one line in each lens. */
const Price = () =>
  PRICE.map((lens, side) => (
    <g key={side} transform={`translate(${side ? LENS : -LENS} 0)`}>
      <polyline
        className="pds-pairlens-price"
        points={lens.map((point) => point.join(',')).join(' ')}
      />
    </g>
  ))

/** Everything around the glasses, for a mask to start from. */
const ALL = { x: -130, y: -60, width: 260, height: 200 }

/** The logo, alive. It takes the colour of the text around it, and stands on
 * any ground: what looks cut out is cut out, so a colour can pour in behind it.
 * This is the drawing for glasses under 70px wide: a bigger one is
 * a file in logo/, at the root of this package. */
export function Logo({
  glasses,
  peek = 'near',
  open,
  asset,
  label,
  className,
}: LogoProps) {
  // NFTs have no hue, so there the price keeps the colour of the ground.
  const id = useId()
  const hue = asset && asset !== 'nft' ? `var(--asset-${asset})` : undefined
  return (
    <span
      ref={start}
      data-pds="logo"
      data-peek={peek}
      data-open={open ? '' : undefined}
      className={cx('pds-pairlens', className)}
      style={hue ? vars({ '--logo-price': hue }) : undefined}
    >
      <svg
        viewBox={glasses ? GLASSES_VIEW_BOX : VIEW_BOX}
        role={label ? 'img' : undefined}
        aria-label={label}
        aria-hidden={label ? undefined : true}
      >
        <defs>
          {/* The lenses with the price taken out of them. */}
          <mask id={`${id}price`} maskUnits="userSpaceOnUse" {...ALL}>
            <rect {...ALL} fill="#fff" />
            <g stroke="#000">
              <Price />
            </g>
          </mask>
          {/* The eyes, except where the shades are. */}
          <mask id={`${id}eyes`} maskUnits="userSpaceOnUse" {...ALL}>
            <rect {...ALL} fill="#fff" />
            <g className="pds-pairlens-shades">
              <path d={FRAME} fill="#000" stroke="#000" strokeWidth={8} />
            </g>
          </mask>
        </defs>
        {!glasses && <path d={NAME} />}
        <g transform={glasses ? undefined : BESIDE_NAME}>
          <g mask={`url(#${id}eyes)`}>
            <g className="pds-pairlens-eyes">
              {[-LENS, LENS].map((x) => (
                <g key={x} transform={`translate(${x} ${EYES})`}>
                  <rect
                    className="pds-pairlens-brow"
                    x={-23}
                    y={-26}
                    width={46}
                    height={13}
                    rx={1.6}
                  />
                  <g className="pds-pairlens-look">
                    <circle className="pds-pairlens-eye" cy={9} r={14} />
                  </g>
                </g>
              ))}
            </g>
          </g>
          <g className="pds-pairlens-shades">
            <g className="pds-pairlens-day">
              <path d={FRAME} mask={`url(#${id}price)`} />
              <path d={DAY_RIM} />
            </g>
            <g className="pds-pairlens-line">
              <Price />
            </g>
            <path className="pds-pairlens-night" d={NIGHT_RIM} />
          </g>
        </g>
      </svg>
    </span>
  )
}
