// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
//
// The one place that reads the logo masters in packages/design-system/logo/. Both icon
// scripts draw from here, so a Windows tile, a favicon and an iPhone icon
// cannot drift apart.
//
// The app icon is three drawings, not one scaled down. The eyebrows and the
// fine line turn to dirt below 64px, so a smaller icon is only the shades with
// a thicker line, and the 16px one is drawn on the pixel grid.

import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { squircleMask } from './squircle.ts'

export const repoRoot = join(
  dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
)
export const logoDir = join(repoRoot, 'packages/design-system/logo')

/** The ground of the app icon. The same gold as `--field-gold`. */
export const ICON_GROUND = '#ddb049'

// sharp lives in apps/marketing; resolve it from that workspace so the root
// package.json does not need a duplicate dependency.
function loadSharp() {
  for (const base of ['package.json', 'apps/marketing/package.json']) {
    try {
      return createRequire(join(repoRoot, base))('sharp')
    } catch {
      /* try next workspace */
    }
  }
  throw new Error(
    'sharp not found. Run `bun install` (it is a devDependency of apps/marketing).',
  )
}

export const sharp = loadSharp()

const MASTER_SIZE = 1024

/** The drawing that still reads at this size. */
export function iconDrawing(size: number): string {
  if (size >= 64) return 'app-icon'
  return size > 20 ? 'app-icon-small' : 'app-icon-tiny'
}

const masters = new Map<string, Promise<Buffer>>()

/** A drawing at 1024px, full bleed or with its corners cut. Cutting them once
 * at full size and scaling down keeps them clean even at 16px. */
function master(drawing: string, rounded: boolean): Promise<Buffer> {
  const key = `${drawing} ${rounded}`
  let made = masters.get(key)
  if (!made) {
    // An SVG is drawn at its own size times density / 72.
    const own = drawing === 'app-icon-tiny' ? 16 : MASTER_SIZE
    const art = sharp(join(logoDir, `${drawing}.svg`), {
      density: (72 * MASTER_SIZE) / own,
    })
      .resize(MASTER_SIZE, MASTER_SIZE)
      .ensureAlpha()
    made = (
      rounded
        ? art.composite([
            { input: squircleMask(MASTER_SIZE), blend: 'dest-in' },
          ])
        : art
    )
      .png()
      .toBuffer() as Promise<Buffer>
    masters.set(key, made)
  }
  return made
}

const scaled = async (size: number, rounded: boolean): Promise<Buffer> =>
  sharp(await master(iconDrawing(size), rounded))
    .resize(size, size, { kernel: 'lanczos3' })
    .png({ compressionLevel: 9 })
    .toBuffer()

/** The app icon with its corners cut, transparent outside them. */
export const roundedIcon = (size: number) => scaled(size, true)

/** The app icon from edge to edge and opaque, for a system that cuts its own
 * corners. */
export const squareIcon = async (size: number): Promise<Buffer> =>
  sharp(await scaled(size, false))
    .flatten({ background: ICON_GROUND })
    .removeAlpha()
    .png({ compressionLevel: 9 })
    .toBuffer()

/** Only the face of the app icon, `width` pixels wide, for icons and panels
 * that draw their own ground. */
export const face = (width: number): Promise<Buffer> =>
  sharp(join(logoDir, 'app-icon-face.svg'), { density: 144 })
    .resize({ width, kernel: 'lanczos3' })
    .png()
    .toBuffer()
