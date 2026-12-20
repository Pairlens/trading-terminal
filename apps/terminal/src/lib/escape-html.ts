// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * HTML-escape a value before it is interpolated into a string that is
 * rendered as markup.
 *
 * i18next runs with `escapeValue: false` (React escapes text nodes on its
 * own), so a translation rendered through `dangerouslySetInnerHTML` gets its
 * interpolated values as raw HTML. Anything a user, a synced profile, a shared
 * link or a community workspace can name must go through this first: on
 * 2026-12-20 a community workspace was published with an
 * `<img onerror=...>` payload as its name.
 */
export function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}
