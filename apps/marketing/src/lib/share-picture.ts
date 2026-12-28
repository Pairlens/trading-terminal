// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'

/**
 * The address of a picture for shared links, from its place in public/.
 *
 * Telegram and the others keep a picture by its address and do not ask for it
 * again: the site had its new logo for days while a shared link still showed
 * the old one. So the address says what is in the file, and a new picture is a
 * new address. The one without the ending answers too, for links from before.
 */
export function sharePicture(path: string, folder = 'public'): string {
  const file = readFileSync(`${folder}${path}`)
  return `${path}?v=${createHash('sha256').update(file).digest('hex').slice(0, 8)}`
}
