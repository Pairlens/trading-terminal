// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0

import { startBehavior } from '../behaviors.ts'
import { cx, hue as hueClass } from '../classes.ts'
import type { ComponentProps, ReactNode } from 'react'
import type { Hue } from '../classes.ts'

/* Site only: the styles of everything in this file ship in site.css. */

const startReceipt = (element: HTMLElement | null) =>
  element ? startBehavior('receipt', element) : undefined

export interface ReceiptProps {
  /** Every line is something you really get. */
  lines: ReadonlyArray<{ label: string; amount: string }>
  total: { label: string; amount: string }
  /** The logo, at the top of the paper. A file, because paper does not move. */
  logo?: ReactNode
  note?: ReactNode
  /** Under the total: the barcode. */
  children?: ReactNode
  className?: string
}

/** A bill that comes out of a printer while the reader scrolls, and adds up to
 * nothing. For money questions, once. A button with `data-pds-print` in the
 * same section prints it again. No parent may have `overflow: hidden`, because
 * the slot sticks to the screen. */
export function Receipt({
  lines,
  total,
  logo,
  note,
  children,
  className,
}: ReceiptProps) {
  return (
    <div className={className}>
      <div ref={startReceipt} data-pds="receipt" className="pds-receipt">
        <div className="pds-receipt-sheet">
          <div className="pds-receipt-tear" />
          <div className="pds-receipt-paper">
            {logo}
            {note != null && <p className="pds-receipt-note">{note}</p>}
            <dl className="pds-receipt-lines">
              {lines.map(({ label, amount }) => (
                <div key={label} className="pds-receipt-line">
                  <dt>{label}</dt>
                  <dd>{amount}</dd>
                </div>
              ))}
              <div className="pds-receipt-total">
                <dt>{total.label}</dt>
                <dd>{total.amount}</dd>
              </div>
            </dl>
            {children != null && (
              <div className="pds-receipt-foot">{children}</div>
            )}
          </div>
        </div>
        <div className="pds-slot" />
      </div>
    </div>
  )
}

const startSticker = (element: HTMLElement | null) =>
  element ? startBehavior('sticker', element) : undefined

export interface StickerProps {
  /** The QR code. Drawn in `currentColor`, with its quiet zone. */
  code: ReactNode
  /** A short order: "Point your camera here". */
  children: ReactNode
  hue?: Hue
  className?: string
}

/** A die-cut sticker with a peeling corner that a mouse can pick up. One per
 * page, over the thing it talks about, with the address written next to it. */
export function Sticker({
  code,
  children,
  hue = 'gold',
  className,
}: StickerProps) {
  return (
    <div
      ref={startSticker}
      data-pds="sticker"
      className={cx('pds-sticker', className)}
    >
      <div className={cx('pds-sticker-edge', hueClass(hue))}>
        <div className="pds-sticker-face">
          <div className="pds-sticker-code">{code}</div>
          <p className="pds-sticker-text">{children}</p>
        </div>
      </div>
      <span className="pds-sticker-flap" aria-hidden="true" />
    </div>
  )
}

/** A phone drawn with one ink border around a real screen of the phone
 * terminal. One per section. */
export function PhoneFrame({ className, ...rest }: ComponentProps<'div'>) {
  return <div className={cx('pds-phone', className)} {...rest} />
}
