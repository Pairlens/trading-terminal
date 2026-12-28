// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
//
// Regenerates every app icon that generate-desktop-icons.ts deliberately
// leaves alone: the macOS .icns, the terminal's PWA and Apple touch icons,
// the favicons and the picture for shared links. Run with:
//
//   bun scripts/generate-brand-icons.ts
//
// Sibling to generate-desktop-icons.ts on purpose. That script owns the
// Windows/Linux set and the installer bitmaps and is wired into Tauri's
// bundle.icon list; this one owns the surfaces Tauri never sees. Both draw
// from the masters in packages/design-system/logo/ through lib/brand-art.ts, so a Windows
// tile and a PWA icon can never drift apart.
//
// Everything it writes is a committed build artifact: re-running is
// idempotent, so it is safe to run after a brand tweak and commit the diff.
//
// What it produces:
//   * apps/desktop/src-tauri/icons/icon.icns (macOS, squircle inset in a
//     transparent canvas the way macOS app icons are drawn)
//   * apps/terminal/public/{logo192,logo512}.png       squircle, transparent corners
//   * apps/terminal/public/icon-maskable-{192,512}.png full bleed, safe zone
//   * apps/terminal/public/apple-touch-icon.png        full bleed, opaque
//   * apps/terminal/public/favicon.ico                 16..256
//   * apps/terminal/public/logo-on-{dark,light}.svg    for the pages with no build step
//   * apps/marketing/public/favicon.ico                the root-probe fallback
//   * apps/marketing/src/assets/{icon,tab-icon}.png     imported, so their URLs are hashed
//   * apps/marketing/public/og.png                     the picture for shared links
//   * apps/marketing/public/logos/pairlens-core.webp   Pairlens Core among the plugins
//   * apps/terminal/src/components/research-page/export/logo.ts  for the foot of a
//     saved report: the drawing for paper, and a picture of it for Word and Excel
//   * apps/desktop/src-tauri/icons/AppIcon.png         the icon at 1024, full bleed
//   * apps/desktop/src-tauri/icons/ios/*               opaque, full bleed
//   * apps/desktop/src-tauri/icons/android/*           adaptive + legacy launcher
//
// macOS note: .icns is NOT full bleed. The system draws app icons at about
// 80% of the tile with the rest transparent, so the artwork carries its own
// rounded corners and its own margin. Shipping a full-bleed square there is
// the classic way to end up with an icon visibly larger than its neighbours
// in the Dock.
//
// The ios/ and android/ sets are here even though no configured Tauri bundle
// target reads them yet, because a mobile target added later would otherwise
// ship whatever brand was current the day `tauri icon` last ran.

import { join } from 'node:path'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import {
  ICON_GROUND,
  face,
  logoDir,
  repoRoot,
  roundedIcon,
  sharp,
  squareIcon,
} from './lib/brand-art.ts'

const iconsDir = join(repoRoot, 'apps/desktop/src-tauri/icons')
const terminalPublic = join(repoRoot, 'apps/terminal/public')
const marketingPublic = join(repoRoot, 'apps/marketing/public')
const marketingAssets = join(repoRoot, 'apps/marketing/src/assets')
const terminalExports = join(
  repoRoot,
  'apps/terminal/src/components/research-page/export',
)
const iosDir = join(iconsDir, 'ios')
const androidDir = join(iconsDir, 'android')

// ---------------------------------------------------------------------------
// ICO container (sharp cannot write .ico)
// ---------------------------------------------------------------------------

// Vista+ reads PNG-compressed ICO entries at every size, which keeps alpha
// (and therefore the squircle corners) intact without hand-rolling DIB + AND
// masks. Same encoder as generate-desktop-icons.ts; kept local because that
// one writes the Tauri exe icon and this one writes the two favicons, and a
// shared copy would put an ICO writer in a module neither of them owns.
function buildIco(images: Array<{ size: number; png: Buffer }>): Buffer {
  const header = Buffer.alloc(6)
  header.writeUInt16LE(0, 0) // reserved
  header.writeUInt16LE(1, 2) // type: icon
  header.writeUInt16LE(images.length, 4)

  let offset = 6 + images.length * 16
  const entries: Array<Buffer> = []
  for (const { size, png } of images) {
    const e = Buffer.alloc(16)
    e.writeUInt8(size >= 256 ? 0 : size, 0) // 0 means 256
    e.writeUInt8(size >= 256 ? 0 : size, 1)
    e.writeUInt8(0, 2) // palette size
    e.writeUInt8(0, 3) // reserved
    e.writeUInt16LE(1, 4) // color planes
    e.writeUInt16LE(32, 6) // bits per pixel
    e.writeUInt32LE(png.length, 8)
    e.writeUInt32LE(offset, 12)
    offset += png.length
    entries.push(e)
  }

  return Buffer.concat([header, ...entries, ...images.map((i) => i.png)])
}

// ---------------------------------------------------------------------------
// ICNS container
// ---------------------------------------------------------------------------

// A list of PNGs, each behind a four-letter name for its size. Writing it here
// instead of calling `iconutil` lets any machine run this script, not only a
// Mac. The 16 and 32 at 1x are left out: they need a raw format of their own,
// and macOS scales the 2x ones down for the few screens that ask.
const ICNS_ENTRIES: Array<[name: string, edge: number]> = [
  ['ic11', 32], // 16 at 2x
  ['ic12', 64], // 32 at 2x
  ['ic07', 128],
  ['ic13', 256], // 128 at 2x
  ['ic08', 256],
  ['ic14', 512], // 256 at 2x
  ['ic09', 512],
  ['ic10', 1024], // 512 at 2x
]

function buildIcns(images: Array<{ name: string; png: Buffer }>): Buffer {
  const chunk = (name: string, data: Buffer) => {
    const head = Buffer.alloc(8)
    head.write(name, 0, 'ascii')
    head.writeUInt32BE(data.length + 8, 4)
    return Buffer.concat([head, data])
  }
  return chunk(
    'icns',
    Buffer.concat(images.map(({ name, png }) => chunk(name, png))),
  )
}

// ---------------------------------------------------------------------------
// Generation
// ---------------------------------------------------------------------------

const TRANSPARENT = { r: 0, g: 0, b: 0, alpha: 0 }

/** The face centred on `edge`, at `share` of the width, over `background`. */
async function faceOn(
  edge: number,
  share: number,
  background: string | typeof TRANSPARENT,
): Promise<Buffer> {
  const width = Math.round(edge * share)
  const art = await face(width)
  const { height = 0 } = await sharp(art).metadata()
  return sharp({
    create: { width: edge, height: edge, channels: 4, background },
  })
    .composite([
      {
        input: art,
        left: Math.round((edge - width) / 2),
        top: Math.round((edge - height) / 2),
      },
    ])
    .png({ compressionLevel: 9 })
    .toBuffer()
}

async function main() {
  const written: Array<string> = []

  const write = (dir: string, file: string, buf: Buffer, note: string) => {
    writeFileSync(join(dir, file), buf)
    written.push(`${file} (${note})`)
  }

  // 1. macOS. The artwork occupies MACOS_CONTENT of the tile and the rest is
  //    transparent margin, which is how the system expects an app icon to be
  //    drawn and what the icon this replaces already did (0.809 measured).
  const MACOS_CONTENT = 0.809
  const icns = buildIcns(
    await Promise.all(
      ICNS_ENTRIES.map(async ([name, edge]) => {
        const content = Math.round(edge * MACOS_CONTENT)
        const margin = Math.round((edge - content) / 2)
        const png: Buffer = await sharp({
          create: {
            width: edge,
            height: edge,
            channels: 4,
            background: TRANSPARENT,
          },
        })
          .composite([
            { input: await roundedIcon(content), left: margin, top: margin },
          ])
          .png({ compressionLevel: 9 })
          .toBuffer()
        return { name, png }
      }),
    ),
  )
  write(iconsDir, 'icon.icns', icns, '16 to 512 at 2x, 128 to 512 at 1x')
  write(iconsDir, 'AppIcon.png', await squareIcon(1024), '1024x1024 full bleed')

  // 2. PWA "any" icons. Transparent corners: the OS draws these on its own
  //    ground and a hard square would read as an unstyled tile.
  write(
    terminalPublic,
    'logo192.png',
    await roundedIcon(192),
    '192x192 squircle',
  )
  write(
    terminalPublic,
    'logo512.png',
    await roundedIcon(512),
    '512x512 squircle',
  )

  // 3. PWA maskable icons. Android crops these to whatever shape the launcher
  //    uses, so everything that must survive sits inside a centred circle of
  //    80% diameter. The face is 1.95:1, so the diagonal is what binds:
  //    w * sqrt(1 + 1/1.95^2) <= 0.8 * edge puts the ceiling at 71% width.
  const MASKABLE_FACE = 0.64
  for (const edge of [192, 512]) {
    write(
      terminalPublic,
      `icon-maskable-${edge}.png`,
      await faceOn(edge, MASKABLE_FACE, ICON_GROUND),
      `${edge}x${edge} full bleed, face at ${Math.round(MASKABLE_FACE * 100)}%`,
    )
  }

  // The desktop app's splash screen and its security check window are plain
  // files with no build step, so they need copies of their own.
  for (const file of ['logo-on-dark.svg', 'logo-on-light.svg']) {
    write(
      terminalPublic,
      file,
      readFileSync(join(logoDir, file)),
      'copy for splashscreen.html and turnstile.html',
    )
  }

  // 4. Apple touch icon. Full bleed square on purpose: iOS applies its own
  //    corner mask, and a PNG with transparent corners is composited onto
  //    white first, which would ring the icon in a white sliver.
  write(
    terminalPublic,
    'apple-touch-icon.png',
    await squareIcon(180),
    '180x180 full bleed',
  )

  // 5. Favicons. 16 and 32 are what a tab actually shows; the rest are for
  //    bookmark bars, Windows shortcuts and the taskbar.
  const FAVICON_SIZES = [16, 24, 32, 48, 64, 128, 256]
  const favicon = buildIco(
    await Promise.all(
      FAVICON_SIZES.map(async (size) => ({
        size,
        png: await roundedIcon(size),
      })),
    ),
  )
  write(terminalPublic, 'favicon.ico', favicon, FAVICON_SIZES.join(', '))
  write(marketingPublic, 'favicon.ico', favicon, FAVICON_SIZES.join(', '))

  // 6. The marketing site's linked icon. It lives in src/assets rather than
  //    public/ so Astro emits it at a content-hashed URL: public/ icons are
  //    cached for a day by vercel.json, which is exactly how a brand swap
  //    ends up serving the old mark to everyone who visited yesterday.
  mkdirSync(marketingAssets, { recursive: true })
  write(marketingAssets, 'icon.png', await roundedIcon(512), '512x512 squircle')
  // What a tab shows. A browser would scale the big one down, eyebrows and all.
  write(marketingAssets, 'tab-icon.png', await roundedIcon(48), '48x48')

  // The picture for shared links. Its words are shapes, so it needs no font.
  write(
    marketingPublic,
    'og.png',
    await sharp(join(logoDir, 'share.svg')).png({ palette: true }).toBuffer(),
    '1200x630',
  )

  // The plugin that is the terminal itself wears the icon of the app. The page
  // cuts the corners.
  write(
    join(marketingPublic, 'logos'),
    'pairlens-core.webp',
    await sharp(await squareIcon(192))
      .webp({ quality: 90 })
      .toBuffer(),
    '192x192',
  )

  // 7. iOS. Full bleed and OPAQUE: iOS masks the icon itself, and App Store
  //    review rejects an icon with an alpha channel outright. The set Tauri
  //    generated carried one on every file, so this is a fix as well as a
  //    brand swap. The `-1` files are the iPad entries at the same pixel
  //    size, which is why they are byte-identical to their twins.
  const IOS_ICONS: Array<[string, number]> = [
    ['AppIcon-20x20@1x.png', 20],
    ['AppIcon-20x20@2x.png', 40],
    ['AppIcon-20x20@2x-1.png', 40],
    ['AppIcon-20x20@3x.png', 60],
    ['AppIcon-29x29@1x.png', 29],
    ['AppIcon-29x29@2x.png', 58],
    ['AppIcon-29x29@2x-1.png', 58],
    ['AppIcon-29x29@3x.png', 87],
    ['AppIcon-40x40@1x.png', 40],
    ['AppIcon-40x40@2x.png', 80],
    ['AppIcon-40x40@2x-1.png', 80],
    ['AppIcon-40x40@3x.png', 120],
    ['AppIcon-60x60@2x.png', 120],
    ['AppIcon-60x60@3x.png', 180],
    ['AppIcon-76x76@1x.png', 76],
    ['AppIcon-76x76@2x.png', 152],
    ['AppIcon-83.5x83.5@2x.png', 167],
    ['AppIcon-512@2x.png', 1024],
  ]
  for (const [file, size] of IOS_ICONS) {
    writeFileSync(join(iosDir, file), await squareIcon(size))
  }
  written.push(`ios/ (${IOS_ICONS.length} files, opaque, 20..1024)`)

  // 8. Android. The adaptive foreground is a 108dp drawable of which only the
  //    centre 72dp survives the launcher's mask, so the face is sized against
  //    what the user sees rather than against the drawable: MASKABLE_FACE of
  //    the visible 72dp. The background is a flat colour resource, so the
  //    foreground ships on transparency and the ground comes from
  //    values/ic_launcher_background.xml.
  const ADAPTIVE_SAFE = 72 / 108
  const ADAPTIVE_FACE = MASKABLE_FACE * ADAPTIVE_SAFE
  // Legacy pre-API-26 launcher icons at 48dp, and the round variant for
  //    launchers that asked for one. Tauri emitted 49px for hdpi, which is
  //    neither the 72px the bucket calls for nor anything else; corrected.
  const DENSITIES: Array<[string, number, number]> = [
    // dir, legacy edge (48dp), adaptive foreground edge (108dp)
    ['mipmap-mdpi', 48, 108],
    ['mipmap-hdpi', 72, 162],
    ['mipmap-xhdpi', 96, 216],
    ['mipmap-xxhdpi', 144, 324],
    ['mipmap-xxxhdpi', 192, 432],
  ]

  const circleMask = (size: number) =>
    Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}">` +
        `<circle cx="${size / 2}" cy="${size / 2}" r="${size / 2}" fill="#ffffff"/>` +
        `</svg>`,
    )

  for (const [dir, legacy, adaptive] of DENSITIES) {
    const target = join(androidDir, dir)
    mkdirSync(target, { recursive: true })

    // Foreground layer: the face only, on transparency.
    writeFileSync(
      join(target, 'ic_launcher_foreground.png'),
      await faceOn(adaptive, ADAPTIVE_FACE, TRANSPARENT),
    )

    // Legacy square, squircle-cut the same way every other platform is.
    writeFileSync(join(target, 'ic_launcher.png'), await roundedIcon(legacy))

    // Legacy round. The ground is a full circle, and the face keeps the size it
    // has on the PWA maskable so the two read the same side by side.
    const round = await sharp(await faceOn(legacy, MASKABLE_FACE, ICON_GROUND))
      .composite([{ input: circleMask(legacy), blend: 'dest-in' }])
      .png({ compressionLevel: 9 })
      .toBuffer()
    writeFileSync(join(target, 'ic_launcher_round.png'), round)
  }
  written.push(
    `android/ (${DENSITIES.length} densities x 3, adaptive face at ` +
      `${Math.round(ADAPTIVE_FACE * 100)}% of canvas = ` +
      `${Math.round(MASKABLE_FACE * 100)}% of the visible area)`,
  )

  // The adaptive background is a colour resource, not a bitmap. Tauri seeds
  // it white.
  writeFileSync(
    join(androidDir, 'values/ic_launcher_background.xml'),
    '<?xml version="1.0" encoding="utf-8"?>\n' +
      '<resources>\n' +
      `  <color name="ic_launcher_background">${ICON_GROUND}</color>\n` +
      '</resources>\n',
  )
  written.push(`android/values/ic_launcher_background.xml (${ICON_GROUND})`)

  // As text, so that the file of a report is made without asking for anything.
  const paper = readFileSync(join(logoDir, 'logo-on-paper.svg'), 'utf8')
  const picture: Buffer = await sharp(Buffer.from(paper))
    .png({ palette: true, colours: 64, compressionLevel: 9 })
    .toBuffer()
  const line = paper
    .replace(/<!--.*?-->/gs, '')
    .replace(/>\s+</g, '><')
    .replace(' width="1279" height="149"', '')
    .trim()
  writeFileSync(
    join(terminalExports, 'logo.ts'),
    `// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** Written by scripts/generate-brand-icons.ts, from logo-on-paper.svg. */

/** How many times it is as wide as it is high. */
export const LOGO_SHAPE = ${(1279 / 149).toFixed(3)}
/** It has no size of its own yet. */
export const LOGO_DRAWING =
  '${line}'
/** The same as a PNG, in base64, for Word and Excel. */
export const LOGO_PICTURE =
  '${picture.toString('base64')}'
`,
  )
  written.push('research-page/export/logo.ts (the foot of a saved report)')

  console.log(`Wrote ${written.length} files:`)
  for (const line of written) console.log(`  ${line}`)
  console.log(
    '\nUntouched by design: the Windows/Linux set and the installer bitmaps.' +
      '\ngenerate-desktop-icons.ts owns those.',
  )
}

await main()
