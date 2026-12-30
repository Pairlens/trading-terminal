// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// The snippets of this page in the colours of a code block. Enough for these
// few lines of TypeScript, and nothing to download.
import { code } from '@pairlens/design-system/classes'

const PARTS =
  /(\/\/[^\n]*|<!--[\s\S]*?-->|'[^']*'|"[^"]*"|`[^`\n]*`|\b(?:import|from|export|function|return|const|let|if|await|new|readonly)\b|\b(?:class|for)(?= )|\b\d+(?:\.\d+)?\b)/

function tint(part: string): string | undefined {
  if (part.startsWith('//') || part.startsWith('<!--')) return code.quiet
  if (/^['"`]/.test(part)) return code.string
  if (/^\d/.test(part)) return code.number
  if (
    /^(import|from|export|function|return|const|let|if|await|new|readonly|class|for)$/.test(
      part,
    )
  ) {
    return code.key
  }
}

export function ScriptCode({ source }: { source: string }) {
  return source.split(PARTS).map((part, i) => {
    const className = tint(part)
    return className ? (
      <span key={i} className={className}>
        {part}
      </span>
    ) : (
      part
    )
  })
}
