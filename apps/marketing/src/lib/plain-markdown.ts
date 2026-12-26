// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0

/** A docs article without what only the site can draw: the imports and the
 * components go, and what a component was wrapped around stays, because a
 * callout holds a warning somebody should read. Code blocks are left alone.
 * They are full of tags that belong there. */
export function plainMarkdown(body: string): string {
  return body
    .split(/^(```[\s\S]*?^```$)/m)
    .map((part) =>
      part.startsWith('```')
        ? part
        : part
            .replace(/^import\s.+\sfrom\s.+$/gm, '')
            .replace(/^<[A-Z]\w*(?:\s[^<]*?)?\/>$/gm, '')
            .replace(/^<\/?[A-Z]\w*(?:\s[^<]*?)?>$/gm, ''),
    )
    .join('')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}
