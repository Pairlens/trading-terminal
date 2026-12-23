// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { Sticker } from '@pairlens/design-system'

/** terminal.pairlens.finance as a QR code, 29 squares wide. Kept as a path,
 * because the address does not change. If it ever does, make a new one and
 * point a phone at it before it ships. */
const SQUARES =
  'M0 0h7v1h-7zM10 0h3v1h-3zM15 0h2v1h-2zM18 0h3v1h-3zM22 0h7v1h-7zM0 1h1v1h-1zM6 1h1v1h-1zM12 1h1v1h-1zM22 1h1v1h-1zM28 1h1v1h-1zM0 2h1v1h-1zM2 2h3v1h-3zM6 2h1v1h-1zM8 2h1v1h-1zM14 2h1v1h-1zM16 2h1v1h-1zM20 2h1v1h-1zM22 2h1v1h-1zM24 2h3v1h-3zM28 2h1v1h-1zM0 3h1v1h-1zM2 3h3v1h-3zM6 3h1v1h-1zM8 3h1v1h-1zM10 3h1v1h-1zM12 3h1v1h-1zM16 3h2v1h-2zM19 3h1v1h-1zM22 3h1v1h-1zM24 3h3v1h-3zM28 3h1v1h-1zM0 4h1v1h-1zM2 4h3v1h-3zM6 4h1v1h-1zM8 4h1v1h-1zM13 4h3v1h-3zM17 4h4v1h-4zM22 4h1v1h-1zM24 4h3v1h-3zM28 4h1v1h-1zM0 5h1v1h-1zM6 5h1v1h-1zM8 5h2v1h-2zM11 5h1v1h-1zM13 5h5v1h-5zM22 5h1v1h-1zM28 5h1v1h-1zM0 6h7v1h-7zM8 6h1v1h-1zM10 6h1v1h-1zM12 6h1v1h-1zM14 6h1v1h-1zM16 6h1v1h-1zM18 6h1v1h-1zM20 6h1v1h-1zM22 6h7v1h-7zM8 7h1v1h-1zM10 7h2v1h-2zM13 7h1v1h-1zM15 7h1v1h-1zM18 7h2v1h-2zM0 8h1v1h-1zM2 8h5v1h-5zM10 8h1v1h-1zM14 8h2v1h-2zM17 8h1v1h-1zM20 8h1v1h-1zM22 8h5v1h-5zM0 9h4v1h-4zM5 9h1v1h-1zM8 9h1v1h-1zM11 9h2v1h-2zM15 9h2v1h-2zM19 9h6v1h-6zM28 9h1v1h-1zM1 10h2v1h-2zM6 10h3v1h-3zM17 10h2v1h-2zM20 10h5v1h-5zM2 11h4v1h-4zM7 11h2v1h-2zM12 11h1v1h-1zM14 11h1v1h-1zM16 11h1v1h-1zM23 11h1v1h-1zM25 11h1v1h-1zM27 11h1v1h-1zM0 12h1v1h-1zM3 12h2v1h-2zM6 12h3v1h-3zM12 12h1v1h-1zM17 12h3v1h-3zM25 12h2v1h-2zM0 13h1v1h-1zM3 13h3v1h-3zM7 13h1v1h-1zM10 13h1v1h-1zM12 13h4v1h-4zM17 13h8v1h-8zM28 13h1v1h-1zM3 14h1v1h-1zM5 14h2v1h-2zM9 14h1v1h-1zM11 14h7v1h-7zM20 14h1v1h-1zM22 14h1v1h-1zM25 14h2v1h-2zM3 15h1v1h-1zM7 15h2v1h-2zM10 15h2v1h-2zM13 15h1v1h-1zM15 15h2v1h-2zM18 15h1v1h-1zM21 15h2v1h-2zM24 15h1v1h-1zM27 15h1v1h-1zM0 16h4v1h-4zM6 16h1v1h-1zM8 16h2v1h-2zM14 16h2v1h-2zM17 16h1v1h-1zM23 16h1v1h-1zM25 16h2v1h-2zM0 17h2v1h-2zM4 17h1v1h-1zM7 17h2v1h-2zM10 17h1v1h-1zM16 17h1v1h-1zM18 17h7v1h-7zM26 17h1v1h-1zM28 17h1v1h-1zM0 18h1v1h-1zM2 18h1v1h-1zM4 18h1v1h-1zM6 18h2v1h-2zM15 18h3v1h-3zM21 18h1v1h-1zM23 18h2v1h-2zM26 18h1v1h-1zM0 19h1v1h-1zM4 19h1v1h-1zM8 19h2v1h-2zM11 19h2v1h-2zM14 19h1v1h-1zM18 19h1v1h-1zM23 19h2v1h-2zM27 19h1v1h-1zM0 20h1v1h-1zM3 20h1v1h-1zM6 20h2v1h-2zM9 20h3v1h-3zM15 20h1v1h-1zM17 20h1v1h-1zM20 20h5v1h-5zM26 20h3v1h-3zM8 21h1v1h-1zM10 21h5v1h-5zM16 21h5v1h-5zM24 21h5v1h-5zM0 22h7v1h-7zM11 22h5v1h-5zM18 22h3v1h-3zM22 22h1v1h-1zM24 22h3v1h-3zM0 23h1v1h-1zM6 23h1v1h-1zM8 23h2v1h-2zM13 23h1v1h-1zM16 23h1v1h-1zM19 23h2v1h-2zM24 23h1v1h-1zM0 24h1v1h-1zM2 24h3v1h-3zM6 24h1v1h-1zM8 24h1v1h-1zM12 24h1v1h-1zM14 24h1v1h-1zM17 24h1v1h-1zM20 24h5v1h-5zM26 24h2v1h-2zM0 25h1v1h-1zM2 25h3v1h-3zM6 25h1v1h-1zM8 25h1v1h-1zM13 25h1v1h-1zM16 25h3v1h-3zM20 25h1v1h-1zM25 25h4v1h-4zM0 26h1v1h-1zM2 26h3v1h-3zM6 26h1v1h-1zM8 26h2v1h-2zM12 26h1v1h-1zM14 26h4v1h-4zM19 26h9v1h-9zM0 27h1v1h-1zM6 27h1v1h-1zM9 27h3v1h-3zM15 27h1v1h-1zM18 27h1v1h-1zM20 27h1v1h-1zM22 27h1v1h-1zM24 27h2v1h-2zM27 27h1v1h-1zM0 28h7v1h-7zM8 28h4v1h-4zM13 28h1v1h-1zM15 28h1v1h-1zM17 28h1v1h-1zM21 28h1v1h-1zM23 28h4v1h-4z'

/** The sticker next to the phone. */
export function ScanSticker() {
  return (
    <Sticker
      className="home-sticker"
      code={
        <svg
          viewBox="-3 -3 35 35"
          role="img"
          aria-label="QR code that opens terminal.pairlens.finance"
          shapeRendering="crispEdges"
        >
          <path fill="currentColor" d={SQUARES} />
        </svg>
      }
    >
      Point your camera here
    </Sticker>
  )
}
